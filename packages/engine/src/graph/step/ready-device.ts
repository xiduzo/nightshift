import type { FlowNode } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { formatUtc } from "@nightshift/time";
import type { Device } from "../../device";
import { otherWork } from "../../git";
import type { HandOffFailure, RunState } from "../../log";
import { deriveWorktrees, isOpenStatus } from "../../read";
import { endedEarly } from "../../run-status";
import { type StepContext, stepFailure } from "../context";
import {
	makeRunWorktree,
	notMade,
	readyRunFolder,
	restoreRunCopy,
} from "./run-worktree";
import type { BodyResult, OpenStep } from "./step-handle";

function isOnline(device: Device): Promise<boolean> {
	return device.state().then(
		(state) => state.online,
		() => false,
	);
}

function isDevice(ctx: StepContext, id: string, device: Device): boolean {
	return ctx.placement.deviceById(id, ctx.run).id === device.id;
}

export function worktreeOn(
	ctx: StepContext,
	runState: RunState,
	device: Device,
): string | null {
	for (const [id, path] of deriveWorktrees(runState, ctx.run).paths) {
		if (isDevice(ctx, id, device)) return path;
	}
	return null;
}

const OTHER_BRANCH = "Start a new run that uses another branch name.";

async function otherRunsWork(
	ctx: StepContext,
	at: Device,
	error: unknown,
): Promise<string | null> {
	const held = error instanceof Refusal ? otherWork(error.message) : null;
	if (!held) return null;
	const has = `The branch "${held.branch}" on ${at.name} has commits that this run does not have.`;
	if (held.shortId === null) return `${has} ${OTHER_BRANCH}`;
	const run = await ctx.runOfCopy(ctx.run.projectId, held.shortId);
	if (!run) return `${has} They are from another run. ${OTHER_BRANCH}`;
	const { status } = await ctx.log.state(run.id);
	const flow = run.flowName === null ? "" : ` of the flow "${run.flowName}"`;
	const from = `${has} They are from the run "${run.title}"${flow}, started on ${formatUtc(run.startedAt)}.`;
	if (isOpenStatus(status)) {
		return `${from} That run has not ended. Let it finish the work.`;
	}
	return endedEarly(status)
		? `${from} Resume that run to finish its work.`
		: `${from} That run finished, and its work is still on that branch. ${OTHER_BRANCH}`;
}

type Handed =
	| { kind: "there"; worktreePath: string }
	| { kind: "failed"; error: string; side: HandOffFailure };

const handing = new Map<string, Promise<Handed>>();

async function handOff(
	ctx: StepContext,
	move: { from: Device; to: Device; cwd: string; stepId: string },
): Promise<Handed> {
	const { from, to } = move;
	const now = deriveWorktrees(await ctx.log.state(ctx.run.id), ctx.run);
	const there = now.paths.get(now.holder);
	if (there !== undefined && isDevice(ctx, now.holder, to)) {
		return { kind: "there", worktreePath: there };
	}
	let sent: { commit: string; branch: string };
	try {
		sent = await from.handOff({ cwd: move.cwd, runBranch: ctx.run.branch });
	} catch (error) {
		return {
			kind: "failed",
			error: `The run's work on ${from.name} cannot move to ${to.name}. ${stepFailure(error, `the hand-off of run ${ctx.run.id}`)}`,
			side: "send",
		};
	}
	const author = ctx.run.startedBy
		? await ctx.gitAuthor(ctx.run.startedBy)
		: null;
	let worktree: { worktreePath: string };
	try {
		worktree = await to.receiveHandOff({
			run: {
				id: ctx.run.id,
				projectId: ctx.run.projectId,
				...(author ? { author } : {}),
			},
			branch: sent.branch,
			commit: sent.commit,
		});
	} catch (error) {
		const why =
			(await otherRunsWork(ctx, to, error)) ??
			stepFailure(error, `the hand-off of run ${ctx.run.id}`);
		return {
			kind: "failed",
			error: `${to.name} could not take the run's work from ${from.name}. ${why}`,
			side: "receive",
		};
	}
	await ctx.log.append({
		type: "HandedOff",
		runId: ctx.run.id,
		stepId: move.stepId,
		payload: {
			from: from.id,
			to: to.id,
			commit: sent.commit,
			branch: sent.branch,
			worktreePath: worktree.worktreePath,
		},
	});
	return { kind: "there", worktreePath: worktree.worktreePath };
}

export async function readyDevice(
	ctx: StepContext,
	node: FlowNode,
	step: OpenStep,
): Promise<BodyResult | null> {
	const works = ctx.kindOf(node).works(node);
	if (works === null) return null;
	const offline = (
		at: Device,
		backup: () => Promise<boolean> = async () => false,
	): BodyResult => ({
		kind: "offline",
		reason: "device-offline",
		deviceId: at.id,
		name: at.name,
		changed: async () => (await isOnline(at)) || (await backup()),
	});
	if (!(await step.device.state()).online) {
		const move = {
			log: ctx.log,
			node,
			run: ctx.run,
			hasSession: (step.existing?.sessions.length ?? 0) > 0,
			inWorktree: works === "worktree",
		};
		const moved = await ctx.placement.moveStep({
			...move,
			stepId: step.stepId,
			from: step.device,
		});
		if (!moved) {
			return offline(
				step.device,
				async () => (await ctx.placement.backupFor(move)) !== null,
			);
		}
		step.device = moved;
	}
	if (works !== "worktree") return null;
	const fail = (error: string, handOffFailed?: HandOffFailure): BodyResult => ({
		kind: "end",
		outcome: "error",
		outputs: { visit: step.visit },
		error,
		...(handOffFailed ? { handOffFailed } : {}),
	});
	const { device } = step;
	let runState = await ctx.log.state(ctx.run.id);
	if (runState.runFolder) {
		const notReady = await readyRunFolder(ctx, step, runState);
		if (notReady?.kind === "offline") return offline(notReady.at);
		if (notReady?.kind === "refused") {
			return fail(notMade(notReady, true, ctx.run.id));
		}
		return null;
	}
	const made = await makeRunWorktree(ctx, runState);
	if (made?.kind === "offline") return offline(made.at);
	if (made?.kind === "refused") {
		return fail(notMade(made, false, ctx.run.id));
	}
	if (made?.kind === "made") {
		runState = await ctx.log.state(ctx.run.id);
		step.tctx.run.worktree = made.worktree.worktreePath;
		step.tctx.run.base_ref = made.worktree.baseRef;
		if (step.tctx.run.branch === "")
			step.tctx.run.branch = made.worktree.branch;
	}
	const { holder, paths } = deriveWorktrees(runState, ctx.run);
	const notBack = (at: Device, error: unknown): BodyResult =>
		fail(
			`${at.name} could not make the run's copy of the project again. ${stepFailure(error, `the worktree of run ${ctx.run.id}`)}`,
		);
	if (isDevice(ctx, holder, device)) {
		const cwd = paths.get(holder) ?? step.worktree;
		const back = await restoreRunCopy(ctx, device, cwd, runState);
		if (back.kind === "refused") return notBack(device, back.error);
		step.worktree = back.kind === "made" ? back.worktreePath : cwd;
		return null;
	}
	const from = ctx.placement.deviceById(holder, ctx.run);
	if (!(await from.state()).online) return offline(from);
	const cwd = paths.get(holder) ?? ctx.run.worktreePath;
	const back = await restoreRunCopy(ctx, from, cwd, runState);
	if (back.kind === "refused") return notBack(from, back.error);
	const key = `${ctx.run.id}/${from.id}/${device.id}`;
	let pending = handing.get(key);
	if (!pending) {
		pending = handOff(ctx, {
			from,
			to: device,
			cwd: back.kind === "made" ? back.worktreePath : cwd,
			stepId: step.stepId,
		}).finally(() => handing.delete(key));
		handing.set(key, pending);
	}
	const handed = await pending;
	if (handed.kind === "failed") return fail(handed.error, handed.side);
	step.worktree = handed.worktreePath;
	return null;
}
