import { beforeEach, describe, expect, test } from "bun:test";
import { event } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate } from "@nightshift/time";
import { localSpaceId } from "../../../../testing/test-support";
import { drizzleNoteUseLog } from "./drizzle-note-use-log";

/** `NoteUseLog` over drizzle, on a database in memory. */

/** The adapter over a database in memory, and `given`, which logs the notes one session got. */
const make = async () => {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	let seq = 0;
	return {
		noteUses: drizzleNoteUseLog(db),
		async given(use: {
			projectId: string;
			at: number;
			notes: string[];
			runId?: string;
			stepId?: string;
			flow?: string;
			node?: string;
		}) {
			const { projectId, at, notes, runId, stepId, flow, node } = use;
			await db.insert(event).values({
				spaceId,
				runId: runId ?? null,
				stepId: stepId ?? null,
				type: "KnowledgeNotesGiven",
				payload: JSON.stringify({ projectId, notes, leftOut: 0, flow, node }),
				at: asDate(at),
				walkerId: "here",
				walkerSeq: ++seq,
			});
		},
	};
};

describe("NoteUseLog over drizzle", () => {
	let under: Awaited<ReturnType<typeof make>>;
	beforeEach(async () => {
		under = await make();
	});

	test("a project with no session that got notes has none", async () => {
		expect(await under.noteUses.uses("p1", { limit: 10 })).toEqual([]);
	});

	test("the sessions of the project, newest first, with their step and its place", async () => {
		await under.given({ projectId: "p1", at: 1_000, notes: ["a"] });
		await under.given({
			projectId: "p1",
			at: 2_000,
			notes: ["a", "b"],
			runId: "run-1",
			stepId: "s1",
			flow: "nightly",
			node: "review/fix",
		});
		await under.given({ projectId: "p2", at: 3_000, notes: ["c"] });
		expect(await under.noteUses.uses("p1", { limit: 10 })).toEqual([
			{
				at: 2_000,
				step: "run-1:s1",
				notes: ["a", "b"],
				flow: "nightly",
				node: "review/fix",
			},
			{ at: 1_000, step: null, notes: ["a"] },
		]);
		expect(await under.noteUses.uses("p1", { limit: 1 })).toHaveLength(1);
	});

	test("since a time, and of one run", async () => {
		const of = (runId: string, at: number) =>
			under.given({ projectId: "p1", at, notes: [runId], runId, stepId: "s1" });
		await of("run-1", 1_000);
		await of("run-2", 2_000);
		await of("run-1", 3_000);
		const notes = async (options: { since?: number; runId?: string }) =>
			(await under.noteUses.uses("p1", { limit: 10, ...options })).map(
				(use) => `${use.at} ${use.notes}`,
			);
		expect(await notes({ since: 2_000 })).toEqual(["3000 run-1", "2000 run-2"]);
		expect(await notes({ runId: "run-1" })).toEqual([
			"3000 run-1",
			"1000 run-1",
		]);
	});
});
