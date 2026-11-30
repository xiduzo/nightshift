import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	type AgentNode,
	type AgentTier,
	personTierIndex,
	renderCommand,
} from "@nightshift/flows";
import { runCommand } from "../../../device";
import { type RunState, scopeKey } from "../../../log";
import { lastHarnessSessionOfNode } from "../../../read";
import type { Climb } from "../../cascade";
import {
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import { heldStep } from "../../position";
import { scopeOf } from "../../route";
import type { RunStateValues } from "../../state";
import {
	type BodyResult,
	RESUME_RULES,
	rerunEntryOf,
	runStep,
	type StepEntry,
	type StepHandle,
} from "../../step";
import { climbing, previousFailure, retryAsk } from "../decide";
import { agentAskNode } from "./agent-ask";
import { cliToolsInstalled, harnessesAdded, programsOf } from "./requirements";
import { agentPrompt, runSession } from "./session";

export function agentNode(node: AgentNode, ctx: StepContext): NodeAction {
	if (node.cascade !== undefined) {
		return climbing(node, ctx, {
			person: retryAsk,
			attempt: (own, climb) => agentTry(node, own, ctx, climb),
		});
	}
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: AGENT.resumeRules(node),
			body: (step, entry) => {
				const rerun =
					entry.kind === "new"
						? rerunEntryOf(node, step.runState, scopeOf(config))
						: undefined;
				const asked = heldStep(state, node.id);
				const answer =
					asked?.kind === "gate" && asked.answer !== undefined
						? asked.answer
						: null;
				return runSession(ctx, node, step, {
					note: answer,
					prompt:
						rerun !== undefined
							? (rerun?.prompt ?? null)
							: entry.kind === "new"
								? null
								: entry.prompt,
					resumeSessionId:
						rerun !== undefined
							? (rerun?.harnessSessionId ?? null)
							: resumeSessionOf(node, entry, state, step, config),
				});
			},
		});
}

function agentTry(
	node: AgentNode,
	own: AgentNode,
	ctx: StepContext,
	climb: Climb<AgentTier>,
): NodeAction {
	const { at } = climb;
	const previous = at.trail.at(-1);
	const resumed =
		at.try > 1 && own.session === "resume" && previous?.session_id
			? previous.session_id
			: null;
	return (state, config) =>
		runStep(ctx, own, state, config, {
			rules: AGENT.resumeRules(own),
			body: async (step, entry) => {
				const asked = heldStep(state, node.id);
				const answer =
					asked?.kind === "gate" && asked.answer !== undefined
						? asked.answer
						: null;
				const told =
					previous === undefined
						? null
						: previousFailure(previous, node.check, at.note);
				const prompt =
					entry.kind !== "new"
						? entry.prompt
						: told === null
							? null
							: resumed !== null
								? told
								: `${agentPrompt(own, step.tctx)}\n\n${told}`;
				const result = await runSession(ctx, own, step, {
					note: answer,
					prompt,
					resumeSessionId:
						entry.kind !== "new" ? entry.harnessSessionId : resumed,
				});
				return checkTry(ctx, node, step, result);
			},
			climb,
		});
}

async function checkTry(
	ctx: StepContext,
	node: AgentNode,
	step: StepHandle,
	result: BodyResult,
): Promise<BodyResult> {
	if (result.kind !== "end") return result;
	const check = node.check;
	if (
		check === undefined ||
		result.outcome === "fail" ||
		result.outcome === "needs-input" ||
		result.outcome === "error"
	) {
		return result;
	}
	const { command, env } = renderCommand(check, step.tctx);
	step.record(null, { type: "command-start", command });
	const run = await runCommand(step.device, {
		command,
		cwd: step.worktree,
		env,
		logPath: ctx.log.files(ctx.run.id).commandLog(step.stepId),
		signal: step.signal,
		onOutput: (stream, text) =>
			step.record(null, { type: "command-output", stream, text }),
	});
	if (run.refused === null) {
		step.record(null, { type: "command-exit", exitCode: run.exitCode });
	}
	const outputs = { ...result.outputs, log_tail: run.logTail };
	if (step.signal.aborted) {
		return {
			kind: "aborted",
			outputs,
			harnessSessionId: result.harnessSessionId ?? null,
		};
	}
	if (run.exitCode === 0) return { ...result, outputs };
	const why =
		run.refused ??
		(run.spawnError !== null
			? `The check could not start: ${run.spawnError}`
			: `The check \`${check}\` exited with code ${run.exitCode ?? "none"}.`);
	return {
		...result,
		outcome: "fail",
		outputs: { ...outputs, outcome: "fail" },
		error: why,
	};
}

export const AGENT: NodeKind<AgentNode> = {
	...PLAIN_KIND,
	type: "agent",
	make: agentNode,
	works: () => "worktree",
	resumeRules: () => RESUME_RULES.agent,
	aux: (node) =>
		node.ask === "person" || personTierIndex(node) !== null
			? [{ kind: "wait" }, { kind: "ask", make: agentAskNode }]
			: [{ kind: "wait" }],
	timeBudget: (node, policy) => ({
		timeoutMinutes: node.timeoutMinutes,
		idleMinutes: node.idleMinutes ?? policy.idleMinutes,
	}),
	logsCommandOutput: (node) => node.check !== undefined,
	connections: (node) => node.connections ?? [],
	programs: programsOf,
	requirements: [cliToolsInstalled, harnessesAdded],
};

function resumeSessionOf(
	node: AgentNode,
	entry: StepEntry,
	state: RunStateValues,
	step: StepHandle,
	config: LangGraphRunnableConfig,
): string | null {
	if (entry.kind !== "new") return entry.harnessSessionId;
	return node.session === "resume"
		? lastSessionOf(node, state, step.runState, config)
		: null;
}

function lastSessionOf(
	node: AgentNode,
	state: RunStateValues,
	runState: RunState,
	config: LangGraphRunnableConfig,
): string | null {
	const own = state.nodes[node.id]?.session_id;
	if (typeof own === "string" && own !== "") return own;
	return lastHarnessSessionOfNode(runState, node.id, scopeKey(scopeOf(config)));
}
