import { harnessLimitsTurns } from "@nightshift/agents/harness-facts";
import { settleCost } from "@nightshift/agents/pricing";
import type {
	AgentAskBrief,
	AgentUsage,
	StepReportOutcome,
} from "@nightshift/agents/types";
import {
	type AgentNode,
	type JsonValue,
	knowledgeFolderPath,
	renderTemplate,
	resolvedAgent,
} from "@nightshift/flows";
import { now } from "@nightshift/time";
import type { SessionEvent, SessionInput } from "../../../device";
import type { EnginePayloads, StepOutputs } from "../../../log";
import { deriveBudgetSpend } from "../../../read";
import {
	DEFAULT_RESUME_PROMPT,
	harnessLabel,
	isWaitKind,
	STOP_GRACE_MS,
	type StepContext,
	stepFailure,
} from "../../context";
import { normalizeOutputData, outputVerdict } from "../../data";
import {
	budgetPassed,
	guardMessage,
	runBudget,
	sessionGuards,
	turnLimit,
} from "../../policy";
import {
	type BodyResult,
	briefOf,
	type StepHandle,
	sessionCostUnknown,
} from "../../step";
import { ASK_CHOICES } from "./agent-ask";
import { closeStream, consumeStream } from "./consume";
import { ASK_OUTCOME, agentOutcomes, stepReportOf } from "./report";
import { programsOf } from "./requirements";
import {
	agentCanMendData,
	canTakeSecondTurn,
	SECOND_TURN,
	type SecondTurn,
	type TurnCut,
} from "./second-turn";

export function agentPrompt(node: AgentNode, tctx: StepHandle["tctx"]): string {
	const rendered = renderTemplate(node.prompt, tctx);
	return node.skill ? `/${node.skill} ${rendered}`.trim() : rendered;
}

function knowledgeOf(
	ctx: Pick<StepContext, "run" | "callPath">,
	node: AgentNode,
): Pick<SessionInput, "knowledge" | "knowledgeOnly" | "knowledgeAt"> {
	if (node.knowledge === false) return {};
	const { projectId, flowName } = ctx.run;
	const at =
		flowName === null
			? {}
			: {
					knowledgeAt: {
						flow: flowName,
						node: [...ctx.callPath, node.id].join("/"),
					},
				};
	if (Array.isArray(node.knowledge)) {
		const folders = node.knowledge.flatMap(
			(folder) => knowledgeFolderPath(folder) ?? [],
		);
		return { knowledgeOnly: { projectId, folders }, ...at };
	}
	return {
		knowledge: {
			projectId,
			...(node.knowledge === true ? { always: true } : {}),
		},
		...at,
	};
}

type AgentReport = {
	outcome: StepReportOutcome;
	summary: string;
	data?: unknown;
	ask?: AgentAskBrief;
};

type SessionEnding = EnginePayloads["SessionEnded"];

const SPENT_EVERY_MS = 5_000;

export async function runSession(
	ctx: StepContext,
	node: AgentNode,
	step: StepHandle,
	input: {
		prompt: string | null;
		resumeSessionId: string | null;
		note: string | null;
		second?: SecondTurn;
	},
): Promise<BodyResult> {
	const { visit } = step;
	const { resumeSessionId, second } = input;
	const turn = new AbortController();
	const { signal } = turn;
	const endWithStep = () => turn.abort(step.signal.reason);
	const prompt = input.prompt ?? agentPrompt(node, step.tctx);

	const end = (
		outcome: string,
		outputs: StepOutputs,
		error: string | null,
		harnessSessionId: string | null,
	): BodyResult => ({ kind: "end", outcome, outputs, error, harnessSessionId });

	const agent = resolvedAgent(node);
	if (!agent && node.profile === undefined) {
		return end(
			"error",
			{ outcome: "error", visit },
			`Agent node "${node.id}" has no harness, model or permission mode: name a profile, or set them on the node.`,
			null,
		);
	}
	const clis = [...new Set(programsOf(node))];
	const budgetUsd = runBudget(ctx);
	const spentBefore =
		budgetUsd === null
			? 0
			: deriveBudgetSpend(step.runState).usd + (second?.spentUsd ?? 0);
	if (budgetUsd !== null && spentBefore >= budgetUsd) {
		step.halt("budget", budgetPassed(budgetUsd, spentBefore));
		return {
			kind: "aborted",
			outputs: second?.outputs ?? {
				visit,
				output: "",
				summary: "",
				session_id: resumeSessionId ?? "",
			},
			harnessSessionId: resumeSessionId,
		};
	}
	const maxTurns = turnLimit(ctx, node);
	const files = await ctx.artifacts.answerFiles(ctx.run.id);
	const common = {
		cwd: step.worktree,
		prompt,
		resumeSessionId: resumeSessionId ?? undefined,
		stepReport: stepReportOf(node),
		artifacts: { runId: ctx.run.id, stepId: step.stepId },
		...(files.length > 0 ? { files } : {}),
		...knowledgeOf(ctx, node),
		signal,
		...(maxTurns !== null ? { maxTurns } : {}),
		...(budgetUsd !== null ? { maxBudgetUsd: budgetUsd - spentBefore } : {}),
	};
	if (step.signal.aborted) endWithStep();
	else step.signal.addEventListener("abort", endWithStep, { once: true });
	const stream = step.device
		.session(
			agent
				? {
						...common,
						harness: agent.harness,
						model: agent.model,
						permissionMode: agent.permissionMode,
						effort: agent.effort,
						...(clis.length > 0 ? { clis } : {}),
						...(node.connections ? { connections: node.connections } : {}),
					}
				: {
						...common,
						offered: {
							profile: node.profile?.profile ?? "",
							...(node.permissionMode
								? { permissionMode: node.permissionMode }
								: {}),
						},
					},
		)
		[Symbol.asyncIterator]();
	const first = await stream.next();
	const harness =
		agent?.harness ??
		(!first.done && first.value.type === "ready" ? first.value.harness : null);
	if (first.done || first.value.type !== "ready" || !harness) {
		step.signal.removeEventListener("abort", endWithStep);
		if (second) return second.asToday();
		return end(
			"error",
			{ outcome: "error", visit },
			!first.done && first.value.type === "refused"
				? first.value.message
				: "The agent could not start.",
			null,
		);
	}

	const session = await step.session({
		prompt,
		resumeSessionId,
		harness,
	});
	const sessionId = session.id;
	const guards = sessionGuards({
		maxTurns: harnessLimitsTurns(harness) ? null : maxTurns,
	});
	const checkBudget = (usage: AgentUsage | undefined) => {
		if (budgetUsd === null || !usage) return;
		const { costUsd } = settleCost(usage, sessionModel);
		if (costUsd !== null && spentBefore + costUsd > budgetUsd) {
			step.halt("budget", budgetPassed(budgetUsd, spentBefore + costUsd));
		}
	};

	let harnessSessionId: string | null = resumeSessionId;
	let sessionModel: string | null = agent?.model || null;
	let ending: SessionEnding | null = null;
	let report: AgentReport | null = null;
	let output = "";
	let afterTool = false;
	let lastMessageId: string | null = null;
	let cut: TurnCut | null = null;
	let loopMessage = "";
	const stoppedByPerson = () =>
		step.signal.aborted && step.signal.reason === "stopped";
	const cutTurn = (why: TurnCut): boolean => {
		if (signal.aborted) return false;
		if (!canTakeSecondTurn(harness, second, harnessSessionId)) return false;
		cut = why;
		turn.abort(why);
		return true;
	};
	step.whenIdle(() => cutTurn("idle"));

	let used: AgentUsage | null = null;
	let spentAt = 0;
	let spentTimer: ReturnType<typeof setTimeout> | undefined;
	let sessionOver = false;
	const logSpent = () => {
		spentTimer = undefined;
		if (sessionOver || !used) return;
		spentAt = now();
		void session
			.spent({ usage: used, ...settleCost(used, sessionModel) })
			.catch(() => {});
	};
	const spendSoFar = (usage: AgentUsage) => {
		used = usage;
		if (spentTimer) return;
		const wait = spentAt + SPENT_EVERY_MS - now();
		if (wait <= 0) logSpent();
		else spentTimer = setTimeout(logSpent, wait);
	};

	let tookATurn = false;

	const onEvent = async (agentEvent: SessionEvent): Promise<void> => {
		if (agentEvent.type === "ready" || agentEvent.type === "refused") return;
		if (agentEvent.type !== "session" && agentEvent.type !== "error") {
			tookATurn = true;
		}
		step.touch();
		if (agentEvent.type === "knowledge") {
			await step.usedKnowledge(sessionId, agentEvent);
			return;
		}
		if (agentEvent.type === "usage") {
			spendSoFar(agentEvent.usage);
			checkBudget(agentEvent.usage);
			return;
		}
		step.record(sessionId, agentEvent);
		const trip = guards.see(agentEvent);
		if (trip) {
			const message = guardMessage(trip);
			if (trip.kind === "looping" && cutTurn("looping")) loopMessage = message;
			else step.halt(trip.kind, message);
		}
		if ("parentToolCallId" in agentEvent && agentEvent.parentToolCallId) return;
		switch (agentEvent.type) {
			case "session":
				harnessSessionId = agentEvent.sessionId;
				sessionModel = agentEvent.model ?? sessionModel;
				await session.assigned(agentEvent.sessionId, agentEvent.model ?? null);
				break;
			case "text":
				if (afterTool || agentEvent.messageId !== lastMessageId) {
					output = "";
					afterTool = false;
					lastMessageId = agentEvent.messageId;
				}
				output += agentEvent.delta;
				break;
			case "tool-start":
			case "tool-end":
			case "tool-result":
				afterTool = true;
				break;
			case "report":
				afterTool = true;
				report = {
					outcome: agentEvent.outcome,
					summary: agentEvent.summary,
					data: agentEvent.data,
					...(agentEvent.ask ? { ask: agentEvent.ask } : {}),
				};
				break;
			case "finished":
				ending = {
					outcome: "finished",
					error: null,
					errorKind: null,
					usage: agentEvent.usage ?? used,
					...settleCost(agentEvent.usage ?? used ?? undefined, sessionModel),
					resetAt: null,
				};
				if (agentEvent.limit === "turns" && maxTurns !== null) {
					step.halt("turns", guardMessage({ kind: "turns", limit: maxTurns }));
				} else if (agentEvent.limit === "budget" && budgetUsd !== null) {
					step.halt(
						"budget",
						budgetPassed(budgetUsd, spentBefore + (ending.costUsd ?? 0)),
					);
				}
				break;
			case "error":
				ending = {
					outcome: stoppedByPerson() ? "stopped" : "failed",
					error:
						cut !== null && agentEvent.kind === "aborted"
							? SECOND_TURN.sessionEnd
							: agentEvent.message,
					errorKind: agentEvent.kind,
					...spentBeforeTheEnd(),
					resetAt: agentEvent.resetAt ?? null,
				};
				break;
		}
	};

	const spentBeforeTheEnd = () =>
		used
			? { usage: used, ...settleCost(used, sessionModel) }
			: { usage: null, costUsd: null };

	const endWithoutResult = (message: string): SessionEnding => ({
		outcome: stoppedByPerson() ? "stopped" : "failed",
		error: step.signal.aborted
			? "The step was stopped."
			: signal.aborted
				? SECOND_TURN.sessionEnd
				: message,
		errorKind: signal.aborted ? "aborted" : "harness",
		...spentBeforeTheEnd(),
		resetAt: null,
	});

	try {
		if (signal.aborted) {
			await closeStream(stream, STOP_GRACE_MS);
			throw new Error("The step was stopped.");
		}
		await consumeStream(
			{ [Symbol.asyncIterator]: () => stream },
			{
				signal,
				graceMs: STOP_GRACE_MS,
				onItem: onEvent,
				isLast: (e) => e.type === "finished" || e.type === "error",
			},
		);
	} catch (error) {
		ending ??= endWithoutResult(
			signal.aborted
				? ""
				: stepFailure(
						error,
						`the session of node "${node.id}" of run ${ctx.run.id}`,
					),
		);
	}
	const final: SessionEnding =
		ending ?? endWithoutResult("The agent stopped without a result.");
	sessionOver = true;
	clearTimeout(spentTimer);
	step.whenIdle(null);
	step.signal.removeEventListener("abort", endWithStep);
	await session.ended(final);
	if (
		resumeSessionId !== null &&
		!tookATurn &&
		!signal.aborted &&
		final.outcome === "failed" &&
		final.errorKind === "harness"
	) {
		if (second) return second.asToday();
		return runSession(ctx, node, step, {
			...input,
			resumeSessionId: null,
			prompt: freshPrompt(node, step, input.prompt),
		});
	}
	if (final.outcome === "finished" && final.costUsd === null) {
		await step.warn(
			"cost-unknown",
			sessionCostUnknown(
				harnessLabel(harness),
				sessionModel,
				(final.usage?.inputTokens ?? 0) + (final.usage?.outputTokens ?? 0) > 0,
			),
		);
	}

	const finalReport = report as AgentReport | null;
	if (finalReport && node.output) {
		finalReport.data = normalizeOutputData(node.output, finalReport.data);
	}
	const said = second?.output || output;
	const outputs: StepOutputs = {
		visit,
		output: said,
		summary: finalReport?.summary || said,
		session_id: harnessSessionId ?? "",
		...(input.note !== null ? { note: input.note } : {}),
	};
	if (finalReport?.data !== undefined) {
		outputs.data = finalReport.data as JsonValue;
	}
	const stopped: BodyResult = { kind: "aborted", outputs, harnessSessionId };
	if (step.signal.aborted) return stopped;
	const secondTurn = (
		prompt: string,
		asToday: () => BodyResult,
		keep: string | null,
	): Promise<BodyResult> =>
		runSession(ctx, node, step, {
			note: input.note,
			prompt,
			resumeSessionId: harnessSessionId,
			second: {
				spentUsd: (second?.spentUsd ?? 0) + (final.costUsd ?? 0),
				output: keep,
				outputs,
				asToday,
			},
		});
	const stoppedAs = (why: TurnCut) => () => {
		if (why === "idle") step.stall();
		else step.halt("looping", loopMessage);
		return stopped;
	};
	const endedByCut = cut as TurnCut | null;
	if (endedByCut !== null && final.outcome !== "finished") {
		return secondTurn(SECOND_TURN.goOn, stoppedAs(endedByCut), null);
	}
	const reportAgain = (problem: string, asToday: BodyResult) =>
		final.outcome === "finished" &&
		canTakeSecondTurn(harness, second, harnessSessionId)
			? secondTurn(SECOND_TURN.reportAgain(problem), () => asToday, output)
			: asToday;
	if (final.outcome === "failed" && isWaitKind(final.errorKind)) {
		return {
			kind: "wait",
			reason: final.errorKind,
			message: final.error ?? final.errorKind,
			resetAt: final.resetAt,
			harnessSessionId,
		};
	}
	const stepError = (error: string) =>
		end("error", { ...outputs, outcome: "error" }, error, harnessSessionId);
	if (finalReport) {
		const outcomes = agentOutcomes(node);
		if (!outcomes.includes(finalReport.outcome)) {
			return reportAgain(
				`"${finalReport.outcome}" is not an outcome of this step. Its outcomes are: ${outcomes.join(", ")}.`,
				stepError(
					`The agent reported "${finalReport.outcome}", which is not an outcome of this node. Its outcomes are: ${outcomes.join(", ")}.`,
				),
			);
		}
		if (node.ask === "person" && finalReport.outcome === ASK_OUTCOME.name) {
			const ask = finalReport.ask ?? {};
			return {
				kind: "ask",
				question: askQuestion(finalReport.summary, output),
				choices: [...ASK_CHOICES],
				outputs: { ...outputs, outcome: ASK_OUTCOME.name },
				brief: briefOf(
					{
						...ask,
						...(ask.recommend
							? {
									recommend: {
										option: ask.recommend.choice,
										...(ask.recommend.reason
											? { reason: ask.recommend.reason }
											: {}),
									},
								}
							: {}),
					},
					ASK_CHOICES,
					true,
				),
			};
		}
		const verdict = outputVerdict(node, finalReport.data);
		if (verdict.kind === "broken") {
			return agentCanMendData(node)
				? reportAgain(verdict.message, stepError(verdict.message))
				: stepError(verdict.message);
		}
		if (verdict.kind === "warning") await step.warn("shape", verdict.message);
		return end(
			finalReport.outcome,
			{ ...outputs, outcome: finalReport.outcome },
			null,
			harnessSessionId,
		);
	}
	if (final.outcome === "finished") {
		if (node.outcomes) {
			return reportAgain(
				SECOND_TURN.noReport,
				stepError(
					`The agent finished with no step report. This node needs one of its outcomes: ${agentOutcomes(node).join(", ")}.`,
				),
			);
		}
		const verdict = outputVerdict(node, undefined);
		if (verdict.kind === "warning") await step.warn("shape", verdict.message);
		if (verdict.kind === "broken") {
			const noData = stepError(
				"The agent finished with no step report, so it gave no data for the output schema.",
			);
			return agentCanMendData(node)
				? reportAgain(SECOND_TURN.noReport, noData)
				: noData;
		}
		return end("pass", { ...outputs, outcome: "pass" }, null, harnessSessionId);
	}
	return end(
		"error",
		{ ...outputs, outcome: "error" },
		final.error ?? "The agent failed.",
		harnessSessionId,
	);
}

function freshPrompt(
	node: AgentNode,
	step: StepHandle,
	followUp: string | null,
): string {
	const own = agentPrompt(node, step.tctx);
	return followUp === null || followUp === DEFAULT_RESUME_PROMPT
		? own
		: `${own}\n\n${followUp}`;
}

function askQuestion(summary: string, output: string): string {
	const short = summary.trim();
	const long = output.trim();
	if (long === "" || long === short) return short;
	if (short === "") return long;
	return `${short}\n\n${long}`;
}
