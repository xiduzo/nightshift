import { event, project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import type { FlowSources, LearningScope } from "@nightshift/flows";
import { asDate } from "@nightshift/time";
import { insertRunRows } from "../../testing/run-rows";
import { localSpaceId } from "../../testing/test-support";
import { drizzleNoteUseLog } from "./adapters/out/drizzle-note-use-log";
import { inMemoryKeptPorts } from "./adapters/out/in-memory-neighbours";

const node = (id: string, extra: object) => ({
	id,
	position: { x: 0, y: 0 },
	...extra,
});

export const PROJECT_FLOWS: FlowSources = {
	nightly: {
		json: {
			version: 9,
			start: "check",
			nodes: [
				node("check", { type: "command", command: "true" }),
				node("review", { type: "call", flow: "fixes" }),
			],
			edges: [],
		},
	},
	fixes: {
		json: {
			version: 9,
			start: "fix",
			nodes: [node("fix", { type: "command", command: "true" })],
			edges: [],
		},
	},
};

export const OF_FLOW: LearningScope = { kind: "flow", flow: "nightly" };
export const OF_NODE: LearningScope = {
	kind: "node",
	flow: "nightly",
	node: "review/fix",
};

export type GivenNotes = {
	projectId: string;
	at: number;
	notes: string[];
	runId?: string;
	stepId?: string;
	flow?: string;
	node?: string;
};

export async function keptPorts() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	let seq = 0;
	const projects = new Set<string>();
	return {
		...inMemoryKeptPorts(),
		noteUses: drizzleNoteUseLog(db),
		async ran(ran: {
			runId: string;
			projectId: string;
			flowName: string | null;
			at: number;
		}) {
			const { runId, projectId, flowName, at } = ran;
			if (!projects.has(projectId)) {
				await db
					.insert(project)
					.values({ id: projectId, spaceId, name: projectId, folder: false });
				projects.add(projectId);
			}
			await insertRunRows(db, {
				id: runId,
				spaceId,
				projectId,
				flowName,
				flow: "{}",
				title: runId,
				worktreePath: "",
				branch: "",
				baseRef: "",
				walkerId: "here",
				deviceId: "here",
				deviceNames: JSON.stringify({ here: "Mac" }),
				createdAt: asDate(at),
			});
		},
		async given(use: GivenNotes) {
			const { projectId, at, notes, runId, stepId, flow, node } = use;
			await db.insert(event).values({
				spaceId,
				runId: runId ?? null,
				stepId: stepId ?? null,
				type: "KnowledgeNotesGiven",
				payload: JSON.stringify({
					projectId,
					notes,
					leftOut: 0,
					...(flow !== undefined && node !== undefined ? { flow, node } : {}),
				}),
				at: asDate(at),
				walkerId: "here",
				walkerSeq: ++seq,
			});
		},
	};
}
