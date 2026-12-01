import { asDate } from "@nightshift/time";
import type { RunRecord } from "../../application/open-run";
import type { RunRecords } from "../../application/ports";

export const THIS_COMPUTER = "this-computer";

export function runRecord(
	run: Pick<RunRecord, "id" | "spaceId"> & Partial<RunRecord>,
): RunRecord {
	const walkerId = run.walkerId ?? THIS_COMPUTER;
	const deviceId = run.deviceId ?? walkerId;
	return {
		projectId: "project-1",
		flowName: null,
		flow: "{}",
		bodyFlows: "{}",
		flowRevision: null,
		bodyFlowRevisions: "{}",
		title: "test",
		worktreePath: "",
		branch: "",
		baseRef: "",
		walkerId,
		deviceId,
		placements: null,
		deviceNames: JSON.stringify({ [deviceId]: "Mac" }),
		fallbacks: null,
		startedBy: null,
		createdAt: asDate(0),
		...run,
	};
}

export function inMemoryRunRecords(walkerId = THIS_COMPUTER) {
	const runs = new Map<string, RunRecord>();
	const twin = {
		add(run: RunRecord) {
			runs.set(run.id, run);
		},
		moveAway(runId: string, to: string) {
			const run = runs.get(runId);
			if (run) runs.set(runId, { ...run, walkerId: to });
		},
		async find(runId: string) {
			return runs.get(runId) ?? null;
		},
		async walkedHere(run: Pick<RunRecord, "walkerId">) {
			return run.walkerId === walkerId;
		},
	};
	return twin satisfies RunRecords;
}

export type InMemoryRunRecords = ReturnType<typeof inMemoryRunRecords>;
