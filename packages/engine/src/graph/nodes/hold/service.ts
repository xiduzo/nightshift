import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	DEFAULT_SERVICE_EVERY_SECONDS,
	DEFAULT_SERVICE_TIMEOUT_MINUTES,
	type Flow,
	nodesWithin,
	renderCommand,
	renderTemplate,
	type ServiceNode,
	sectionPath,
	serviceSection,
	type TemplateContext,
} from "@nightshift/flows";

import type { HoldSection, ServiceSpec, StepOutputs } from "../../../log";
import {
	endedAtReason,
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import { scopeOf } from "../../route";
import {
	type BodyResult,
	RESUME_RULES,
	runStep,
	type StepHandle,
} from "../../step";

export function serviceStepNode(
	node: ServiceNode,
	ctx: StepContext,
): NodeAction {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: SERVICE.resumeRules(node),
			body: (step) => bringUp(ctx, node, step, config),
		});
}

export const SERVICE: NodeKind<ServiceNode> = {
	...PLAIN_KIND,
	type: "service",
	make: serviceStepNode,
	works: () => "worktree",
	aux: () => [{ kind: "wait" }],
	resumeRules: () => RESUME_RULES.fresh,
	endSentence: (node, outcome) =>
		outcome === "ready" ? null : endedAtReason(node, outcome),
	timeBudget: () => ({ timeoutMinutes: undefined, idleMinutes: undefined }),
};

export function renderService(
	node: ServiceNode,
	tctx: TemplateContext,
): ServiceSpec {
	const { ready } = node;
	const parts = [node.start, ready.command ?? "", node.stop ?? ""];
	const { command, env } = renderCommand(parts.join(SEPARATOR), tctx);
	const [start = "", readyCommand = "", stop = ""] = command.split(SEPARATOR);
	return {
		start,
		ready:
			ready.url !== undefined
				? { url: renderTemplate(ready.url, tctx).trim() }
				: { command: readyCommand },
		everySeconds: ready.everySeconds ?? DEFAULT_SERVICE_EVERY_SECONDS,
		timeoutMinutes: ready.timeoutMinutes ?? DEFAULT_SERVICE_TIMEOUT_MINUTES,
		stop: node.stop !== undefined ? stop : null,
		env,
		...(node.secrets && node.secrets.length > 0
			? { secrets: node.secrets }
			: {}),
	};
}

const SEPARATOR = "\u0000";

async function bringUp(
	ctx: StepContext,
	node: ServiceNode,
	step: StepHandle,
	config: LangGraphRunnableConfig,
): Promise<BodyResult> {
	const { stepId, visit, signal } = step;
	const runId = ctx.run.id;
	const scope = scopeOf(config);
	const spec = renderService(node, step.tctx);
	if ("url" in spec.ready && spec.ready.url === "") {
		return {
			kind: "end",
			outcome: "error",
			outputs: { visit },
			error: `The ready URL is empty. Check the ready check of "${node.id}".`,
		};
	}
	const section = sectionOf(ctx.flow, node);
	let logged = false;
	step.record(null, {
		type: "service",
		state: "starting",
		command: spec.start,
	});
	const result = await ctx.services.bringUp({
		runId,
		nodeId: node.id,
		scope,
		device: step.device,
		here: step.device.id === ctx.run.walkerId,
		cwd: step.worktree,
		spec,
		logPath: ctx.log.files(runId).serviceLog(stepId),
		signal,
		onStarted: async ({ pid, startedAt }) => {
			await ctx.log.append({
				type: "ServiceStarted",
				runId,
				stepId,
				payload: {
					nodeId: node.id,
					scope,
					...(section ? { section } : {}),
					deviceId: step.device.id,
					cwd: step.worktree,
					logPath: ctx.log.files(runId).serviceLog(stepId),
					pid,
					startedAt,
					spec,
				},
			});
			logged = true;
		},
	});
	const outputs: StepOutputs = { visit, log_tail: result.logTail };
	if (result.kind === "ready") {
		if (result.data !== undefined) outputs.data = result.data;
		step.record(null, { type: "service", state: "ready" });
		return { kind: "end", outcome: "ready", outputs, error: null };
	}
	if (logged) {
		await ctx.log.append({
			type: "ServiceStopped",
			runId,
			stepId,
			payload: {
				nodeId: node.id,
				scope,
				why: result.kind === "failed" ? "failed" : "stopped",
			},
		});
	}
	if (result.kind === "aborted") return { kind: "aborted", outputs };
	step.record(null, {
		type: "service",
		state: "failed",
		reason: result.reason,
	});
	return { kind: "end", outcome: "failed", outputs, error: result.reason };
}

function sectionOf(flow: Flow, node: ServiceNode): HoldSection | undefined {
	const id = serviceSection(node);
	if (id === null) return undefined;
	const section = sectionPath(flow, id).at(-1);
	return section ? { id, nodes: nodesWithin(flow, section) } : undefined;
}
