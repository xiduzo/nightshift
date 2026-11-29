import { event, project, run } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import type { FlowSources, LearningScope } from "@nightshift/flows";
import { asDate } from "@nightshift/time";
import { localSpaceId } from "../../testing/test-support";
import { drizzleNoteUseLog } from "./adapters/out/drizzle-note-use-log";
import { inMemoryKeptPorts } from "./adapters/out/in-memory-neighbours";

/**
 * What the tests of knowledge/kept share: the flows of a project that a
 * scope of a note can name, and every port of the slice, with the log of
 * the notes the steps got over a database in memory. Test code: production
 * code never imports this file.
 */

const node = (id: string, extra: object) => ({
	id,
	position: { x: 0, y: 0 },
	...extra,
});

/**
 * The flows of a project: `nightly` with the nodes `check` and `review`,
 * and `review` is a Subflow of `fixes`, which has the node `fix`.
 */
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

/** The flow `nightly`. */
export const OF_FLOW: LearningScope = { kind: "flow", flow: "nightly" };
/** The node `fix`, in the Subflow `review` of `nightly`. */
export const OF_NODE: LearningScope = {
	kind: "node",
	flow: "nightly",
	node: "review/fix",
};

/** One session that got kept notes, as a test logs it. */
export type GivenNotes = {
	projectId: string;
	at: number;
	notes: string[];
	runId?: string;
	stepId?: string;
	flow?: string;
	node?: string;
};

/**
 * Every port of knowledge/kept: the log of the notes the steps got over a
 * database in memory, and the others in memory. A use-case test starts
 * here. `given` logs the notes one session got: a test never gets the
 * database.
 */
export async function keptPorts() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	let seq = 0;
	const projects = new Set<string>();
	return {
		...inMemoryKeptPorts(),
		noteUses: drizzleNoteUseLog(db),
		/** A run of a flow of a project that started at `at`. `flowName` null: a quick run. */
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
			await db.insert(run).values({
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
