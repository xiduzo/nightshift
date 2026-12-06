import type { Database } from "@nightshift/db";
import { project, runFacts } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { FLOW_VERSION } from "@nightshift/flows";
import { eq } from "drizzle-orm";
import {
	createRunBus,
	type EngineEventType,
	type EnginePayloads,
} from "../../log";
import { appendEvent } from "../../testing/append-event";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { localSpaceId } from "../../testing/test-support";
import {
	type DrizzleOpenWorkDeps,
	drizzleOpenWork,
} from "./adapters/out/drizzle-open-work";
import { drizzleWaits } from "./adapters/out/drizzle-waits";
import { inMemoryRecoveryPorts } from "./adapters/out/in-memory-neighbours";
import type { OpenWork } from "./application/ports";

export const HERE = "this-computer";
export const FAR = "device-far";

const FLOW = JSON.stringify({
	version: FLOW_VERSION,
	start: "a",
	nodes: [{ id: "a", type: "agent", prompt: "work" }],
	edges: [],
});

export type EventSpec = {
	type: EngineEventType;
	payload: unknown;
	stepId?: string | null;
	sessionId?: string | null;
};

function put(db: Database, runId: string, e: EventSpec, walkerId: string) {
	return appendEvent(
		db,
		{
			runId,
			type: e.type,
			payload: e.payload as EnginePayloads[EngineEventType],
			stepId: e.stepId ?? null,
			sessionId: e.sessionId ?? null,
		},
		walkerId,
	);
}

export async function recoveryGround() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	await db.insert(project).values([
		{ id: "project-1", spaceId, name: "one", folder: false },
		{ id: "project-2", spaceId, name: "two", folder: false },
	]);
	const log = testRunLog(db, { walkerId: HERE, dataDir: "/nowhere" });
	const letGone: string[] = [];
	return {
		deps: {
			db,
			log,
			bus: createRunBus(),
			flowOf: (row) => JSON.parse(row.flow),
			calledFlowsOf: (row) => JSON.parse(row.bodyFlows),
			runHolds: {
				ended: async () => {},
				notContinuing: async (runId) => {
					letGone.push(runId);
				},
				resuming: async () => {},
			},
		} satisfies DrizzleOpenWorkDeps,
		letGone,
		async addRun(
			id: string,
			events: readonly EventSpec[],
			given: { projectId?: string; walkerId?: string; writer?: string } = {},
		) {
			const walkerId = given.walkerId ?? HERE;
			await insertRunRows(db, {
				id,
				spaceId,
				projectId: given.projectId ?? "project-1",
				flow: FLOW,
				bodyFlows: "{}",
				title: id,
				worktreePath: "",
				branch: "",
				baseRef: "",
				walkerId,
				deviceId: walkerId,
				deviceNames: JSON.stringify({ [walkerId]: "Mac" }),
			});
			for (const e of events) await put(db, id, e, given.writer ?? walkerId);
		},
		moveHere: (runId: string) =>
			put(
				db,
				runId,
				{ type: "WalkerMoved", payload: { from: FAR, to: HERE, by: null } },
				FAR,
			),
	};
}

export async function recoveryPorts() {
	const { deps, letGone, addRun } = await recoveryGround();
	const store = drizzleOpenWork(deps);
	const openWork = {
		...store,
		pruned: 0,
		closed: [] as { runId: string; reason: string }[],
		letGone,
		async pruneCheckpoints() {
			await store.pruneCheckpoints();
			openWork.pruned++;
		},
		async close(runId: string, cut: Parameters<OpenWork["close"]>[1]) {
			await store.close(runId, cut);
			openWork.closed.push({ runId, reason: cut.reason });
		},
	};
	return {
		...inMemoryRecoveryPorts(),
		openWork,
		waits: drizzleWaits(deps),
		addRun,
		events: (runId: string) => deps.log.events(runId),
		async factsNotWritten(runId: string) {
			await deps.db.delete(runFacts).where(eq(runFacts.runId, runId));
		},
	};
}
