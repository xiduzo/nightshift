import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	DEFAULT_LEASE_TTL_MINUTES,
	type Flow,
	type LeaseNode,
	leaseSection,
	nodesWithin,
	renderTemplate,
	sectionPath,
} from "@nightshift/flows";

import type { LeaseAnswer } from "../../../contract";
import type { HoldSection, StepOutputs } from "../../../log";
import {
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import { heldStep } from "../../position";
import { scopeOf } from "../../route";
import type { PendingWait } from "../../state";
import {
	type BodyResult,
	type OwnWait,
	pendingWaitOf,
	RESUME_RULES,
	runStep,
	type StepHandle,
} from "../../step";

export const LEASE_RETRY_MINUTES = 1;

export function leaseStepNode(node: LeaseNode, ctx: StepContext): NodeAction {
	return (state, config) => {
		const pending = pendingWaitOf(heldStep(state, node.id));
		return runStep(ctx, node, state, config, {
			rules: LEASE.resumeRules(node),
			outputs: (step) => ({
				visit: step.visit,
				name: renderName(node, step),
				waited_minutes: pending ? waitedMinutes(ctx, pending) : 0,
			}),
			body: (step) => askForLease(ctx, node, step, pending, config),
		});
	};
}

export const LEASE: NodeKind<LeaseNode> = {
	...PLAIN_KIND,
	type: "lease",
	make: leaseStepNode,
	resumeRules: () => RESUME_RULES.wait,
	aux: () => [{ kind: "wait" }],
	endSentence: () => null,
	timeBudget: () => ({ timeoutMinutes: undefined, idleMinutes: undefined }),
};

function renderName(node: LeaseNode, step: StepHandle): string {
	return renderTemplate(node.name, step.tctx).trim();
}

function waitedMinutes(ctx: StepContext, pending: PendingWait): number {
	return Math.round((ctx.now() - pending.streak.since) / ctx.minuteMs);
}

async function askForLease(
	ctx: StepContext,
	node: LeaseNode,
	step: StepHandle,
	pending: PendingWait | null,
	config: LangGraphRunnableConfig,
): Promise<BodyResult> {
	const name = renderName(node, step);
	const waited = pending ? waitedMinutes(ctx, pending) : 0;
	const outputs: StepOutputs = {
		visit: step.visit,
		name,
		waited_minutes: waited,
	};
	if (step.signal.aborted) return { kind: "aborted", outputs };
	if (name === "") {
		return {
			kind: "end",
			outcome: "error",
			outputs,
			error: `The name of the lease is empty. Check the name of "${node.id}".`,
		};
	}
	const ttlMinutes = node.ttlMinutes;
	const answer: LeaseAnswer = await ctx.leases.take(ctx.run, {
		name,
		...(ttlMinutes !== undefined ? { ttlMinutes } : {}),
	});
	if (answer.kind === "held") {
		const section = sectionOf(ctx.flow, node);
		await ctx.log.append({
			type: "LeaseTaken",
			runId: ctx.run.id,
			stepId: step.stepId,
			payload: {
				name,
				nodeId: node.id,
				ttlMinutes: ttlMinutes ?? DEFAULT_LEASE_TTL_MINUTES,
				scope: scopeOf(config),
				...(section ? { section } : {}),
			},
		});
		step.record(null, { type: "lease", name, held: true });
		return { kind: "end", outcome: "held", outputs, error: null };
	}

	const now = ctx.now();
	const since = pending?.streak.since ?? now;
	const retry = now + LEASE_RETRY_MINUTES * ctx.minuteMs;
	if (answer.kind === "unreachable") {
		return sleep({
			until: retry,
			deadline: null,
			message: `Waits for the computer that keeps this Space, to take the lease "${name}".`,
			lease: { name, holder: null, holderTitle: null },
		});
	}

	const { holder } = answer;
	const deadline = since + (node.waitMinutes ?? 0) * ctx.minuteMs;
	if (now >= deadline) {
		step.record(null, {
			type: "lease",
			name,
			held: false,
			holder: holder.runId,
			holderTitle: holder.runTitle,
		});
		return {
			kind: "end",
			outcome: "busy",
			outputs: {
				...outputs,
				holder: holder.runId,
				holder_title: holder.runTitle,
			},
			error: null,
		};
	}
	return sleep({
		until: retry,
		deadline,
		message: `Waits for the lease "${name}". The run "${holder.runTitle}" holds it.`,
		lease: { name, holder: holder.runId, holderTitle: holder.runTitle },
	});
}

function sectionOf(flow: Flow, node: LeaseNode): HoldSection | undefined {
	const id = leaseSection(node);
	if (id === null) return undefined;
	const section = sectionPath(flow, id).at(-1);
	return section ? { id, nodes: nodesWithin(flow, section) } : undefined;
}

function sleep(wait: Omit<OwnWait, "reason">): BodyResult {
	return { kind: "sleep", reason: "lease", ...wait };
}
