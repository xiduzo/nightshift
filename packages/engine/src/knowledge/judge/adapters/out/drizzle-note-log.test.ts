import { describe, expect, test } from "bun:test";
import { event } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate } from "@nightshift/time";
import { localSpaceId } from "../../../../testing/test-support";
import { drizzleNoteLog } from "./drizzle-note-log";

async function setup() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	let seq = 0;
	const logged = (
		type: string,
		at: number,
		payload: object,
		on: { runId?: string; stepId?: string; sessionId?: string } = {},
	) =>
		db.insert(event).values({
			spaceId,
			runId: on.runId ?? null,
			stepId: on.stepId ?? null,
			sessionId: on.sessionId ?? null,
			type,
			payload: JSON.stringify(payload),
			at: asDate(at),
			walkerId: "here",
			walkerSeq: ++seq,
		});
	return { log: drizzleNoteLog(db), logged };
}

describe("drizzleNoteLog", () => {
	test("gives the facts of a project of the kinds asked, oldest first", async () => {
		const { log, logged } = await setup();
		const scope = { kind: "flow", flow: "nightly" } as const;
		const on = { runId: "r1", stepId: "s1", sessionId: "x" };
		await logged(
			"KnowledgeNotesGiven",
			1000,
			{ projectId: "p1", notes: ["a"], leftOut: 0 },
			on,
		);
		await logged(
			"KnowledgeNotesJudged",
			2000,
			{ projectId: "p1", helped: ["a"], wrong: [] },
			on,
		);
		await logged(
			"KnowledgeNoteChanged",
			3000,
			{
				projectId: "p1",
				note: "a",
				change: "retired",
				noteScope: scope,
				file: "learnings/retired/flows/nightly/r1.md",
				reason: "wrong-reports",
			},
			{ runId: "r2" },
		);
		await logged("KnowledgeTidied", 4000, {
			projectId: "p1",
			first: true,
			retired: 1,
			tried: 0,
			waits: 0,
		});
		await logged("KnowledgeNotesGiven", 5000, {
			projectId: "p2",
			notes: ["a"],
			leftOut: 0,
		});
		const all = ["given", "judged", "changed", "tidied"] as const;
		expect(await log.facts("p1", { kinds: all, limit: 10 })).toEqual([
			{ kind: "given", at: 1000, runId: "r1", stepId: "s1", notes: ["a"] },
			{
				kind: "judged",
				at: 2000,
				runId: "r1",
				stepId: "s1",
				sessionId: "x",
				helped: ["a"],
				wrong: [],
			},
			{
				kind: "changed",
				at: 3000,
				runId: "r2",
				note: "a",
				change: "retired",
				scope,
				file: "learnings/retired/flows/nightly/r1.md",
				reason: "wrong-reports",
			},
			{ kind: "tidied", at: 4000, corrected: false },
		]);
		expect(
			(await log.facts("p1", { kinds: ["given", "tidied"], limit: 10 })).map(
				(fact) => fact.kind,
			),
		).toEqual(["given", "tidied"]);
		expect(
			(await log.facts("p1", { kinds: all, limit: 10, since: 2500 })).map(
				(fact) => fact.at,
			),
		).toEqual([3000, 4000]);
		expect(
			(await log.facts("p1", { kinds: all, limit: 1 })).map((fact) => fact.at),
		).toEqual([4000]);
	});

	test("a tidy that restored notes is the one that corrected them", async () => {
		const { log, logged } = await setup();
		await logged("KnowledgeTidied", 1000, {
			projectId: "p1",
			first: false,
			retired: 0,
			tried: 0,
			waits: 0,
			restored: 0,
			folded: 0,
		});
		expect(await log.facts("p1", { kinds: ["tidied"], limit: 10 })).toEqual([
			{ kind: "tidied", at: 1000, corrected: true },
		]);
	});
});
