import { randomUUID } from "node:crypto";
import { Command, type LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	applyVariableWrites,
	type FlowNode,
	type TemplateContext,
	type VariableResult,
} from "@nightshift/flows";
import { dataProblem } from "@nightshift/flows/json-schema";
import {
	type DerivedStep,
	type FlowScore,
	flowScores,
	knowledgeUseEvent,
	type RunEndReason,
	type RunState,
	type StepBudget,
	type StepOutcome,
	type StepOutputs,
	scopeKey,
} from "../../log";
import { deriveBudgetSpend, deriveWorktrees, pullRequestOf } from "../../read";
import { isTestRun } from "../../run-status";
import { keptNames } from "../../variables";
import { outrun, placeOf } from "../branches";
import {
	climbCommand,
	climbNext,
	climbOutputs,
	climbValues,
	stepRung,
} from "../cascade";
import {
	emit,
	keptFlowOf,
	STOP_AFTER_STEP_REASON,
	STOP_TIME_REASON,
	type StepContext,
	stopAtOf,
	templateContext,
} from "../context";
import { keepShapes, stepShapes } from "../data";
import { budgetPassed, runBudget } from "../policy";
import { positionOf } from "../position";
import { endOutrun, parkCommand, route, scopeOf } from "../route";
import type { RunStateValues } from "../state";
import { callStopped, haltMessages } from "./abort";
import { worktreeOn } from "./ready-device";
import { withServiceTails } from "./service-tails";
import type {
	AbortReason,
	BeginStep,
	OpenStep,
	StepHandle,
	StepStart,
} from "./step-handle";

const SCORED_TYPES: ReadonlySet<FlowNode["type"]> = new Set([
	"command",
	"agent",
	"value",
]);

async function dataScores(
	step: StepHandle,
	node: FlowNode,
	outputs: StepOutputs,
): Promise<FlowScore[]> {
	if (!SCORED_TYPES.has(node.type)) return [];
	const { scores, refused } = flowScores(outputs.data);
	for (const message of refused) await step.warn("score", message);
	return scores;
}

export async function beginStep(
	ctx: StepContext,
	node: FlowNode,
	state: RunStateValues,
	config: LangGraphRunnableConfig,
	start: StepStart = { kind: "new" },
	runState?: RunState,
): Promise<BeginStep> {
	const runId = ctx.run.id;
	const scope = scopeOf(config);
	let device = ctx.placement.deviceFor(node, ctx.run);
	const logged = runState ?? (await ctx.log.state(runId));
	if (ctx.kindOf(node).followsWork(node) && !logged.runFolder) {
		const { holder } = deriveWorktrees(logged, ctx.run);
		device = ctx.placement.deviceById(holder, ctx.run);
	}
	const standIn = start.kind === "new" ? start.standIn : undefined;
	const { timeoutMinutes, idleMinutes } =
		start.kind === "new" && (start.untimed || standIn)
			? { timeoutMinutes: undefined, idleMinutes: undefined }
			: ctx.kindOf(node).timeBudget(node, ctx.policy());
	const budget: StepBudget = {
		...(timeoutMinutes ? { timeoutMs: timeoutMinutes * ctx.minuteMs } : {}),
		...(idleMinutes !== undefined
			? { idleMs: idleMinutes * ctx.minuteMs }
			: {}),
	};
	const parked = (
		status: "failed" | "stopped",
		reason: string | null,
		endReason: RunEndReason,
	) => ({
		kind: "parked" as const,
		command: parkCommand({
			node,
			status,
			reason,
			endReason,
			step: null,
			atStopTime: endReason === "stop_time",
		}),
	});

	let stepId: string;
	let path: string;
	let visit: number;
	let existing: DerivedStep | null = null;
	const lost = outrun(ctx.flow, logged, node.id, scope);
	if (start.kind === "new") {
		if (lost) {
			return {
				kind: "parked",
				command: new Command({ update: { pending: { [node.id]: null } } }),
			};
		}
		if (ctx.signal().aborted) {
			return parked("stopped", null, "stopped_by_person");
		}
		if (logged.stopAfterStep) {
			return parked("stopped", STOP_AFTER_STEP_REASON, "stopped_by_person");
		}
		const stopAt = stopAtOf(state, config);
		if (stopAt !== null && ctx.now() >= stopAt) {
			return parked("stopped", STOP_TIME_REASON, "stop_time");
		}
		const limit = ctx.policy().maxSteps ?? ctx.settings().maxStepsPerRun;
		if (logged.stepsSinceWalk >= limit) {
			return parked(
				"failed",
				`The run reached the limit of ${limit} steps before node "${node.id}". Resume it to continue.`,
				"guard.max_steps",
			);
		}
		const budgetUsd = runBudget(ctx);
		if (budgetUsd !== null) {
			const spent = deriveBudgetSpend(logged).usd;
			if (spent >= budgetUsd) {
				const reason = budgetPassed(budgetUsd, spent, node.id);
				await ctx.log.append({
					type: "RunWarned",
					runId,
					payload: { kind: "budget", message: reason },
				});
				return parked("failed", reason, "guard.budget");
			}
		}
		stepId = randomUUID();
		path = ctx.log.files(runId).transcript(stepId);
		visit = positionOf(state, logged, scope).nextVisit(node);
		const logPath =
			!standIn && ctx.kindOf(node).logsCommandOutput(node)
				? ctx.log.files(runId).commandLog(stepId)
				: null;
		const rung = standIn ? null : stepRung(start.climb?.root ?? node, state);
		await ctx.log.append({
			type: "StepStarted",
			runId,
			stepId,
			payload: {
				nodeId: node.id,
				nodeType: node.type,
				visit,
				transcriptPath: path,
				logPath,
				scope,
				deviceId: standIn ? ctx.run.deviceId : device.id,
				...(standIn === "kept"
					? { kept: true as const }
					: standIn
						? { test: standIn }
						: {}),
				...(rung ? { rung } : {}),
				...budget,
			},
		});
	} else {
		existing = logged.steps.get(start.stepId) ?? null;
		if (!existing) throw new Error(`Step not found: ${start.stepId}`);
		if (lost) {
			return {
				kind: "parked",
				command: await endOutrun(ctx, node.id, existing, state),
			};
		}
		stepId = existing.id;
		visit = existing.visit;
		if (existing.moved) {
			device = ctx.placement.deviceFor(node, ctx.run, existing.deviceId);
		}
		if (start.kind === "reopen") {
			await ctx.log.append({
				type: "StepReopened",
				runId,
				stepId,
				payload: { prompt: start.prompt, ...budget },
			});
		}
	}
	const changed = () =>
		ctx.bus.publish(runId, { kind: "step-changed", stepId });
	if (!(start.kind === "continue" && start.quiet)) {
		changed();
		emit(config, {
			type: "step-started",
			stepId,
			nodeId: node.id,
			visit,
			reopened: start.kind !== "new",
		});
	}

	const recorder = await ctx.recorders.open(runId, stepId);

	const stepController = new AbortController();
	const runSignal = ctx.signal();
	const onStop = () =>
		stepController.abort(
			(callStopped(runSignal) ? "cut" : "stopped") satisfies AbortReason,
		);
	if (runSignal.aborted) onStop();
	else runSignal.addEventListener("abort", onStop, { once: true });
	const timer = timeoutMinutes
		? setTimeout(
				() => stepController.abort("timeout" satisfies AbortReason),
				timeoutMinutes * ctx.minuteMs,
			)
		: undefined;
	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	let takeIdle: (() => boolean) | null = null;
	const stall = (more?: string) => {
		if (stepController.signal.aborted) return;
		if (more) haltMessages.set(stepController.signal, more);
		stepController.abort("idle" satisfies AbortReason);
	};
	const touch = () => {
		if (idleMinutes === undefined || stepController.signal.aborted) return;
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => {
			if (takeIdle?.()) touch();
			else stall();
		}, idleMinutes * ctx.minuteMs);
	};
	touch();
	const unrace = placeOf(ctx.flow, node.id)
		? ctx.races.running(scopeKey(scope), node.id, () =>
				stepController.abort("outrun" satisfies AbortReason),
			)
		: () => {};

	const { climb } = start;
	const climbed = climb ? climbOutputs(climb.root, climb.at) : null;

	let closed = false;
	const leaveOpen = () => {
		if (closed) return;
		closed = true;
		recorder.close();
		clearTimeout(timer);
		clearTimeout(idleTimer);
		runSignal.removeEventListener("abort", onStop);
		unrace();
	};

	const handle: OpenStep = {
		stepId,
		visit,
		device,
		worktree: worktreeOn(ctx, logged, device) ?? ctx.run.worktreePath,
		existing,
		runState: logged,
		tctx: {
			...withServiceTails(
				ctx,
				templateContext(ctx, state, config),
				logged.holds,
				scope,
			),
			...(climb ? { cascade: climbValues(climb.root, climb.at) } : {}),
		},
		signal: stepController.signal,
		opened: start.kind,
		record(sessionId, stepEvent) {
			const entry = recorder.record(sessionId, stepEvent);
			emit(config, { type: "transcript", entry });
		},
		touch,
		halt(reason, message) {
			if (stepController.signal.aborted) return;
			haltMessages.set(stepController.signal, message);
			stepController.abort(reason satisfies AbortReason);
		},
		whenIdle(take) {
			takeIdle = take;
		},
		stall,
		async warn(kind, message) {
			await ctx.log.append({
				type: "RunWarned",
				runId,
				stepId,
				payload: { kind, message },
			});
			changed();
		},
		async usedKnowledge(sessionId, { projectId, use }) {
			await ctx.log
				.append({
					...knowledgeUseEvent(projectId, use, "step"),
					runId,
					stepId,
					sessionId,
				})
				.then(changed, (error) => {
					console.warn("A use of the knowledge was not logged:", error);
				});
		},
		async session(started) {
			const sessionId = randomUUID();
			await ctx.log.append({
				type: "SessionStarted",
				runId,
				stepId,
				sessionId,
				payload: started,
			});
			changed();
			return {
				id: sessionId,
				async assigned(harnessSessionId, model) {
					await ctx.log.append({
						type: "HarnessSessionAssigned",
						runId,
						stepId,
						sessionId,
						payload: { harnessSessionId, model },
					});
					changed();
				},
				async spent(spent) {
					const told = await ctx.log.spend({
						spaceId: ctx.run.spaceId,
						runId,
						stepId,
						sessionId,
						walkerId: await ctx.log.walkerId(),
						spent,
						at: ctx.now(),
					});
					if (told) changed();
				},
				async ended(payload) {
					await ctx.log.append({
						type: "SessionEnded",
						runId,
						stepId,
						sessionId,
						payload,
					});
				},
			};
		},
		async end(ended, endOutputs, endError, extra) {
			leaveOpen();
			let outcome = ended;
			let outputs = climbed ? { ...endOutputs, ...climbed } : endOutputs;
			let error = endError;
			const written = extra?.skipWrites
				? ({ ok: true, values: {} } as const)
				: await writeVariables(ctx, node, handle.tctx, outcome, outputs);
			if (!written.ok) {
				outcome = "error";
				outputs = { ...outputs, outcome };
				error = written.error;
			}
			const variables =
				written.ok && Object.keys(written.values).length > 0
					? written.values
					: undefined;
			const lasting = !isTestRun(logged) && standIn !== "kept";
			const keptFlow = variables && lasting ? keptFlowOf(ctx, scope) : null;
			const keptWritten =
				variables && keptFlow
					? Object.keys(variables).filter((name) =>
							keptNames(ctx.flow).has(name),
						)
					: [];
			const shapes =
				extra?.skipWrites || !lasting
					? undefined
					: stepShapes(ctx, node, scope, outcome, outputs);
			const opened = standIn ? null : pullRequestOf(outputs);
			if (opened) {
				await ctx.log.append({
					type: "PullRequestOpened",
					runId,
					payload: { url: opened },
				});
			}
			await ctx.log.append({
				type: "StepEnded",
				runId,
				stepId,
				payload: {
					outcome,
					outputs,
					error,
					...(variables ? { variables } : {}),
					...(keptFlow && keptWritten.length > 0
						? {
								kept: { flowName: keptFlow.flowName, names: keptWritten },
							}
						: {}),
					...(extra?.costUsd !== undefined ? { costUsd: extra.costUsd } : {}),
					...(extra?.costSource !== undefined
						? { costSource: extra.costSource }
						: {}),
					...(written.ok && extra?.guard ? { guard: extra.guard } : {}),
					...(written.ok && extra?.endReason
						? { endReason: extra.endReason }
						: {}),
					...(extra?.handOffFailed
						? { handOffFailed: extra.handOffFailed }
						: {}),
					...(written.ok && lasting && extra?.memory
						? { memory: extra.memory }
						: {}),
					...(shapes ? { shapes } : {}),
				},
			});
			if (shapes) await keepShapes(ctx, scope, node, shapes);
			changed();
			emit(config, {
				type: "step-ended",
				stepId,
				nodeId: node.id,
				visit,
				outcome,
			});
			return {
				stepId,
				visit,
				outcome,
				outputs,
				error,
				...(written.ok && extra?.guard ? { guard: extra.guard } : {}),
				...(written.ok && extra?.endReason
					? { endReason: extra.endReason }
					: {}),
				...(extra?.harnessSessionId !== undefined
					? { harnessSessionId: extra.harnessSessionId }
					: {}),
				...(variables ? { variables } : {}),
			};
		},
		async endAndGo(outcome, outputs, error, more = {}) {
			const { update, trail, ...extra } = more;
			const next = climb
				? climbNext(climb, { outcome, outputs, error }, trail)
				: null;
			const scores =
				next || standIn ? [] : await dataScores(handle, node, outputs);
			const end = await handle.end(outcome, outputs, error, {
				...extra,
				...(next ? { skipWrites: true } : {}),
			});
			for (const { score, value } of scores) {
				await ctx.log.append({
					type: "Scored",
					runId,
					stepId,
					payload: { score, value, label: null },
				});
			}
			if (climb && next) return climbCommand(climb.root, end, next);
			return route(ctx, state, node, end, config, update);
		},
		leaveOpen,
	};
	return { kind: "step", step: handle };
}

function writeVariables(
	ctx: StepContext,
	node: FlowNode,
	tctx: TemplateContext,
	outcome: StepOutcome,
	outputs: StepOutputs,
): Promise<VariableResult> | VariableResult {
	if (!node.set || node.set.length === 0) return { ok: true, values: {} };
	return applyVariableWrites({
		node,
		variables: ctx.flow.variables ?? [],
		outcome,
		context: { ...tctx, nodes: { ...tctx.nodes, [node.id]: outputs } },
		checkSchema: dataProblem,
	});
}
