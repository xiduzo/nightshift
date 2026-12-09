import type { FlowNode } from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";
import { now } from "@nightshift/time";
import type { Device } from "../../device";
import { type DerivedStep, readTranscriptFile } from "../../log";
import { deriveSteps } from "../../read";
import type { StepContext } from "../context";
import type { OpenStep } from "./step-handle";

const SNAPSHOT_MS = 60_000;
const STOPPED_SNAPSHOT_MS = 10_000;

export type ChangesWatch = {
	record(): Promise<void>;
};

export async function watchChanges(
	ctx: StepContext,
	node: FlowNode,
	step: OpenStep,
): Promise<ChangesWatch | null> {
	if (ctx.kindOf(node).works(node) !== "worktree") return null;
	if (step.runState.runFolder) return null;
	const { device } = step;
	const { snapshotWorktree, worktreeChanges } = device;
	if (!snapshotWorktree || !worktreeChanges) return null;
	const where = `step ${step.stepId} of run ${ctx.run.id}`;
	const cwd = step.worktree;

	const known = step.existing ? await recorded(ctx, step) : null;
	let start = known?.start ?? null;
	let last = known?.last ?? null;
	if (!start) {
		try {
			const { tree } = await snapshotWorktree({
				cwd,
				refresh: await aloneNow(ctx, step),
				signal: AbortSignal.timeout(SNAPSHOT_MS),
			});
			start = { tree, at: now() };
			step.record(null, { type: "worktree-snapshot", tree });
		} catch (error) {
			console.warn(
				`[engine] no snapshot of the worktree for ${where} on ${device.name}: ${messageOf(error)}`,
			);
			return null;
		}
	}
	const from = start;

	return {
		async record() {
			try {
				const changes = await worktreeChanges({
					cwd,
					from: from.tree,
					refresh: await aloneNow(ctx, step),
					signal: AbortSignal.timeout(
						step.signal.aborted ? STOPPED_SNAPSHOT_MS : SNAPSHOT_MS,
					),
				});
				if (changes.tree === (last ?? from.tree)) return;
				const overlapped = await othersActive(ctx, step, from.at);
				step.record(null, {
					type: "worktree-changes",
					from: from.tree,
					to: changes.tree,
					files: changes.files,
					...(changes.omitted ? { omitted: changes.omitted } : {}),
					...(overlapped ? { overlapped: true } : {}),
				});
				last = changes.tree;
			} catch (error) {
				console.warn(
					`[engine] what ${where} changed in the worktree is not known: ${messageOf(error)}`,
				);
			}
		},
	};
}

async function recorded(
	ctx: StepContext,
	step: Pick<OpenStep, "stepId" | "existing">,
): Promise<{
	start: { tree: string; at: number } | null;
	last: string | null;
} | null> {
	try {
		const entries = await readTranscriptFile(
			ctx.log
				.files(ctx.run.id)
				.transcriptToRead(step.stepId, step.existing?.transcriptPath ?? ""),
		);
		let start: { tree: string; at: number } | null = null;
		let last: string | null = null;
		for (const { event, at } of entries) {
			if (event.type === "worktree-snapshot") start = { tree: event.tree, at };
			else if (event.type === "worktree-changes") last = event.to;
		}
		return { start, last };
	} catch {
		return null;
	}
}

async function aloneNow(
	ctx: StepContext,
	step: Pick<OpenStep, "stepId" | "device">,
): Promise<boolean> {
	const at = now();
	return !(await othersActive(ctx, step, at, at + 1));
}

async function othersActive(
	ctx: StepContext,
	step: Pick<OpenStep, "stepId" | "device">,
	from: number,
	to: number = now(),
): Promise<boolean> {
	const steps = deriveSteps(await ctx.log.state(ctx.run.id));
	return steps.some(
		(other) =>
			other.id !== step.stepId &&
			activeBetween(other, from, to) &&
			sharesWorktree(ctx, other, step.device),
	);
}

function sharesWorktree(
	ctx: StepContext,
	other: DerivedStep,
	device: Device,
): boolean {
	if (other.nodeType === "call") return false;
	if (ctx.placement.deviceById(other.deviceId, ctx.run).id !== device.id) {
		return false;
	}
	const node = [ctx.flow, ...Object.values(ctx.flows)]
		.flatMap((flow) => flow.nodes)
		.find((n) => n.id === other.nodeId && n.type === other.nodeType);
	if (node) return ctx.kindOf(node).works(node) === "worktree";
	return other.nodeType === "agent" || other.nodeType === "command";
}

export function activeBetween(
	step: Pick<DerivedStep, "startedAt" | "endedAt" | "sleeps" | "gateWaits">,
	from: number,
	to: number,
): boolean {
	const start = Math.max(step.startedAt, from);
	const end = Math.min(step.endedAt ?? to, to);
	if (start >= end) return false;
	const pauses = [...step.sleeps, ...step.gateWaits]
		.map((pause) => [pause.from, pause.to ?? to] as const)
		.sort((a, b) => a[0] - b[0]);
	let covered = start;
	for (const [pauseFrom, pauseTo] of pauses) {
		if (pauseFrom > covered) return true;
		covered = Math.max(covered, pauseTo);
		if (covered >= end) return false;
	}
	return covered < end;
}
