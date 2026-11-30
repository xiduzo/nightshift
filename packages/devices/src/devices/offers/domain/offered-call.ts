import type { AgentProfileSettings } from "@nightshift/flows";
import type { WorkCall, WorkRequest } from "../../../contract";
import { type OfferedInput, offeredInput } from "./call-input";
import {
	clampToCap,
	type DeviceOffer,
	offerFor,
	offersNothingOr,
} from "./offers";

export const NO_STARTER =
	"Night Shift does not know who started this run. Start it again to run its steps.";

type Named = { name: string };

type RunNamed = { id: string; projectId: string };

export function snapshotsOf<S, C>(
	device: Named & { snapshotWorktree?: S; worktreeChanges?: C },
): { snapshotWorktree: S; worktreeChanges: C } {
	const { snapshotWorktree, worktreeChanges } = device;
	if (!snapshotWorktree || !worktreeChanges) {
		throw new Error(`${device.name} takes no snapshots of a worktree.`);
	}
	return { snapshotWorktree, worktreeChanges };
}

export function runFoldersOf<R>(device: Named & { runFolder?: R }): {
	runFolder: R;
} {
	const { runFolder } = device;
	if (!runFolder) throw new Error(`${device.name} makes no run folders.`);
	return { runFolder };
}

export const NEEDS_CLONE: ReadonlySet<WorkCall["kind"]> = new Set([
	"worktree",
	"restoreWorktree",
	"runFolder",
	"itemBranch",
	"handOff",
	"receiveHandOff",
	"snapshotWorktree",
	"worktreeChanges",
	"session",
	"exec",
	"readFile",
]);

export const GIT_CALLS: ReadonlySet<WorkCall["kind"]> = new Set([
	"worktree",
	"restoreWorktree",
	"itemBranch",
	"handOff",
	"receiveHandOff",
	"snapshotWorktree",
	"worktreeChanges",
]);

export function folderNamed(call: WorkCall): { cwd: unknown } | null {
	switch (call.kind) {
		case "session":
		case "exec":
		case "readFile":
			return { cwd: call.input.cwd };
		case "itemBranch":
		case "handOff":
		case "snapshotWorktree":
		case "worktreeChanges":
		case "restoreWorktree":
			return { cwd: call.cwd };
		case "capabilities":
		case "worktree":
		case "runFolder":
		case "receiveHandOff":
		case "callTool":
		case "decide":
		case "request":
		case "secret":
			return null;
	}
}

export function worksIn(folder: string | null, cwd: unknown): boolean {
	return folder !== null && cwd === folder;
}

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isRunId(runId: string): boolean {
	return RUN_ID.test(runId);
}

function idsNamed(call: WorkCall): {
	run?: RunNamed;
	branch?: { name: string };
	files?: { runId: string } | undefined;
	knowledge?: ({ projectId: string } | undefined)[];
} {
	switch (call.kind) {
		case "worktree":
		case "restoreWorktree":
		case "runFolder":
		case "receiveHandOff":
			return { run: call.run };
		case "handOff":
			return { branch: { name: call.runBranch } };
		case "session":
			return {
				files: call.input.artifacts,
				knowledge: [call.input.knowledge, call.input.knowledgeOnly],
			};
		case "exec":
			return {
				files: call.input.artifacts,
				knowledge: [call.input.knowledge],
			};
		case "capabilities":
		case "itemBranch":
		case "snapshotWorktree":
		case "worktreeChanges":
		case "readFile":
		case "callTool":
		case "decide":
		case "request":
		case "secret":
			return {};
	}
}

export function foreignIds(
	call: WorkCall,
	own: Pick<WorkRequest, "runId" | "projectId"> & { branch: string | null },
): string | null {
	const { runId, projectId } = own;
	const { run, branch, files, knowledge = [] } = idsNamed(call);
	if (run && (run.id !== runId || run.projectId !== projectId)) {
		return "This device adds a folder only for the run that asks.";
	}
	if (
		(branch && branch.name !== own.branch) ||
		(files && files.runId !== runId) ||
		knowledge.some((read) => read && read.projectId !== projectId)
	) {
		return "This device works only for the run that asks.";
	}
	return null;
}

export function offeredCallRefusal(
	call: WorkCall,
	deviceName: string,
	offers: readonly DeviceOffer[],
): string | null {
	if (offers.length === 0) return offersNothingOr(deviceName, offers);
	const refused = `${deviceName} runs only the profiles its owner offers to this Space. ${offersNothingOr(deviceName, offers)}`;
	switch (call.kind) {
		case "worktree":
		case "restoreWorktree":
		case "runFolder":
		case "itemBranch":
		case "handOff":
		case "receiveHandOff":
		case "snapshotWorktree":
		case "worktreeChanges":
		case "readFile":
			return null;
		case "session": {
			if (!("offered" in call.input)) return refused;
			const { profile } = call.input.offered;
			return offerFor(offers, profile) !== undefined
				? null
				: offersNothingOr(deviceName, offers, profile);
		}
		default:
			return refused;
	}
}

export function offeredSession(
	input: OfferedInput,
	profile: AgentProfileSettings,
	cap: DeviceOffer["permissionCap"],
) {
	return {
		...offeredInput(input),
		underOffer: true as const,
		harness: profile.harness,
		model: profile.model,
		permissionMode: clampToCap(
			input.offered.permissionMode ?? profile.permissionMode,
			cap,
		),
		...(profile.effort !== undefined ? { effort: profile.effort } : {}),
		...(profile.clis.length > 0 ? { clis: profile.clis } : {}),
		...(profile.connections.length > 0
			? { connections: profile.connections }
			: {}),
	};
}
