import { Refusal } from "@nightshift/refusal";
import { instant } from "@nightshift/time";
import type { RunStatus } from "../../../run-status";

export type RunFile = {
	path: string;
	size: number;
	modifiedAt: number;
};

export type RunFiles = {
	here: boolean;
	files: RunFile[];
	more: boolean;
	cleanupAt: number | null;
	removed: { at: number } | null;
};

export const NO_FILES: RunFiles = {
	here: false,
	files: [],
	more: false,
	cleanupAt: null,
	removed: null,
};

export function isOpenStatus(status: RunStatus): boolean {
	return status === "running" || status === "waiting" || status === "sleeping";
}

export async function keepsWork(
	runId: string,
	status: RunStatus,
	reads: { flowUnread(runId: string): Promise<boolean> },
): Promise<boolean> {
	return (
		isOpenStatus(status) ||
		(status === "interrupted" && (await reads.flowUnread(runId)))
	);
}

export type KnownRun = {
	id: string;
	projectId: string;
	createdAt: number;
	endedAt: number | null;
	keeps: boolean;
	runFolder: boolean;
};

export type KnownRunReads = {
	runRow(runId: string): Promise<{ projectId: string; createdAt: Date }>;
	runState(runId: string): Promise<{
		status: RunStatus;
		end: { at: number } | null;
		runFolder: boolean;
	}>;
	flowUnread(runId: string): Promise<boolean>;
	isActive(runId: string): boolean;
};

export async function knownRun(
	runId: string,
	reads: KnownRunReads,
): Promise<KnownRun | null> {
	let row: { projectId: string; createdAt: Date };
	try {
		row = await reads.runRow(runId);
	} catch (error) {
		if (error instanceof Refusal && error.kind === "not-found") return null;
		throw error;
	}
	const state = await reads.runState(runId);
	return {
		id: runId,
		projectId: row.projectId,
		createdAt: instant(row.createdAt),
		endedAt: state.end?.at ?? null,
		keeps:
			reads.isActive(runId) || (await keepsWork(runId, state.status, reads)),
		runFolder: state.runFolder,
	};
}
