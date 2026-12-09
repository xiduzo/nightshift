import type { TemplateContext } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { Device, RestoredWorktree, RunFolder, RunRef } from "../../device";
import type { RunRow, RunState } from "../../log";
import { awaitsWorktree, type RunWorktree, runWorktree } from "../../read";
import { noRunFolders } from "../../run-folders";
import { type StepContext, stepFailure } from "../context";

export type MadeWorktree =
	| { kind: "made"; worktree: RunWorktree }
	| { kind: "offline"; at: Device }
	| { kind: "refused"; at: Device; error: unknown };

const making = new Map<string, Promise<MadeWorktree>>();

export function withLoggedWorktree(ctx: StepContext, runState: RunState): void {
	if (ctx.run.branch !== "") return;
	ctx.run = { ...ctx.run, ...runWorktree(ctx.run, runState) };
}

export async function makeRunWorktree(
	ctx: StepContext,
	runState: RunState,
): Promise<MadeWorktree | null> {
	if (!awaitsWorktree(runState)) return null;
	const runId = ctx.run.id;
	let pending = making.get(runId);
	if (!pending) {
		pending = make(ctx, runState).finally(() => making.delete(runId));
		making.set(runId, pending);
	}
	const made = await pending;
	if (made.kind === "made") ctx.run = { ...ctx.run, ...made.worktree };
	return made;
}

export function notMade(
	made: { at: Device; error: unknown },
	runFolder: boolean,
	runId: string,
): string {
	return runFolder
		? `${made.at.name} could not make the run's folder. ${stepFailure(made.error, `the run folder of run ${runId}`)}`
		: `${made.at.name} could not make the run's copy of the project. ${stepFailure(made.error, `the worktree of run ${runId}`)}`;
}

export async function prepareRun(ctx: StepContext): Promise<string | null> {
	const runState = await ctx.log.state(ctx.run.id);
	const made = await makeRunWorktree(ctx, runState);
	return made?.kind === "refused"
		? notMade(made, runState.runFolder, ctx.run.id)
		: null;
}

async function runFolderOn(device: Device, run: RunRef): Promise<RunFolder> {
	if (!device.runFolder) {
		throw new Refusal("conflict", noRunFolders(device.name));
	}
	return device.runFolder({ id: run.id, projectId: run.projectId });
}

function runDeviceOf(ctx: StepContext, row: RunRow): Device {
	return ctx.placement.deviceById(row.deviceId, row);
}

async function make(
	ctx: StepContext,
	runState: RunState,
): Promise<MadeWorktree> {
	const row = ctx.run;
	const at = runDeviceOf(ctx, row);
	if (!(await at.state()).online) return { kind: "offline", at };
	if (runState.runFolder) {
		try {
			const { worktreePath } = await runFolderOn(at, row);
			return created(ctx, { worktreePath, branch: "", baseRef: "" });
		} catch (error) {
			return { kind: "refused", at, error };
		}
	}
	const author = row.startedBy ? await ctx.gitAuthor(row.startedBy) : null;
	let worktree: RunWorktree;
	let warning: string | undefined;
	try {
		const made = await at.worktree({
			id: row.id,
			projectId: row.projectId,
			...(row.baseRef !== "" ? { baseRef: row.baseRef } : {}),
			...(author ? { author } : {}),
		});
		worktree = {
			worktreePath: made.worktreePath,
			branch: made.branch,
			baseRef: made.baseRef,
		};
		warning = made.warning;
	} catch (error) {
		return { kind: "refused", at, error };
	}
	return created(ctx, worktree, warning);
}

async function created(
	ctx: StepContext,
	worktree: RunWorktree,
	warning?: string,
): Promise<MadeWorktree> {
	const runId = ctx.run.id;
	await ctx.log.append({ type: "WorktreeCreated", runId, payload: worktree });
	if (warning) {
		await ctx.log.append({
			type: "RunWarned",
			runId,
			payload: { kind: "base-ref", message: warning },
		});
	}
	return { kind: "made", worktree };
}

export type RestoredCopy =
	| { kind: "there" }
	| { kind: "made"; worktreePath: string }
	| { kind: "refused"; error: unknown };

const THERE: RestoredCopy = { kind: "there" };

const restoring = new Map<string, Promise<RestoredCopy>>();

const found = new WeakMap<AbortSignal, Set<string>>();

function restoredWarning(
	device: string,
	from: RestoredWorktree["from"],
): string {
	const gone = `The run's copy of the project on ${device} was gone.`;
	switch (from) {
		case "branch":
			return `${gone} Night Shift made it again from the run's branch.`;
		case "kept":
			return `${gone} Night Shift made it again from the work it kept.`;
		case "origin":
			return `${gone} Night Shift made it again from the run's branch on the remote.`;
		case "base":
			return `${gone} Night Shift made it again from where the run started. It does not have the changes of earlier steps.`;
	}
}

export async function restoreRunCopy(
	ctx: StepContext,
	at: Device,
	cwd: string,
	runState: RunState,
): Promise<RestoredCopy> {
	const signal = ctx.drive();
	const there = found.get(signal) ?? new Set<string>();
	found.set(signal, there);
	if (there.has(at.id)) return THERE;
	const key = `${ctx.run.id}/${at.id}`;
	let pending = restoring.get(key);
	if (!pending) {
		pending = restore(ctx, at, cwd, runState).finally(() =>
			restoring.delete(key),
		);
		restoring.set(key, pending);
	}
	const restored = await pending;
	if (restored.kind !== "refused") there.add(at.id);
	return restored;
}

async function restore(
	ctx: StepContext,
	at: Device,
	cwd: string,
	runState: RunState,
): Promise<RestoredCopy> {
	const row = ctx.run;
	const author = row.startedBy ? await ctx.gitAuthor(row.startedBy) : null;
	let restored: RestoredWorktree | null;
	try {
		restored =
			(await at.restoreWorktree({
				run: {
					id: row.id,
					projectId: row.projectId,
					baseRef: runWorktree(row, runState).baseRef,
					...(author ? { author } : {}),
				},
				cwd,
			})) ?? null;
	} catch (error) {
		return { kind: "refused", error };
	}
	if (!restored) return THERE;
	await ctx.log.append({
		type: "RunWarned",
		runId: row.id,
		payload: {
			kind: "base-ref",
			message: restoredWarning(at.name, restored.from),
		},
	});
	return { kind: "made", worktreePath: restored.worktreePath };
}

export type FolderStep = {
	device: Device;
	worktree: string;
	tctx: TemplateContext;
};

export async function readyRunFolder(
	ctx: StepContext,
	step: FolderStep,
	runState: RunState,
): Promise<Exclude<MadeWorktree, { kind: "made" }> | null> {
	const { device } = step;
	const onRunDevice = runDeviceOf(ctx, ctx.run).id === device.id;
	if (onRunDevice) {
		const made = await makeRunWorktree(ctx, runState);
		if (made && made.kind !== "made") return made;
	}
	let folder: RunFolder;
	try {
		folder = await runFolderOn(device, ctx.run);
	} catch (error) {
		return { kind: "refused", at: device, error };
	}
	if (onRunDevice && folder.made) {
		await ctx.log.append({
			type: "RunWarned",
			runId: ctx.run.id,
			payload: {
				kind: "base-ref",
				message: `The folder of this run on ${device.name} was gone. Night Shift made a new, empty one.`,
			},
		});
	}
	step.worktree = folder.worktreePath;
	step.tctx.run.worktree = folder.worktreePath;
	return null;
}
