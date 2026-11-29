import { afterEach, expect, test } from "bun:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { project } from "@nightshift/db/schema";
import { NIGHT_SHIFT } from "../contract";
import { createSandbox, type Sandbox } from "../testing";
import { testKnowledge } from "../testing/knowledge";
import { PROJECT_FLOWS } from "./learnings/test-support";

/**
 * A kept note that a person retires, restores or moves (ADR 48), through
 * the one door the daemon hands out: what the next step gets, and what a
 * person and an agent can read.
 */

const sandboxes: Sandbox[] = [];
const closes: (() => void)[] = [];
afterEach(async () => {
	for (const close of closes.splice(0)) close();
	await Promise.all(sandboxes.splice(0).map((s) => s.cleanup()));
});

const ADA = { id: "person-ada", name: "Ada" };
const NOTE = "Zebras need the VPN.";

/** A Device with project p1, its flows `nightly` and `fixes`, and one note told for `nightly`. */
async function device() {
	const sandbox = await createSandbox();
	sandboxes.push(sandbox);
	await sandbox.db
		.insert(project)
		.values({ id: "p1", spaceId: sandbox.spaceId, name: "p1" });
	const built = testKnowledge(sandbox, {
		pageWaitMs: 5_000,
		flows: { flows: async () => PROJECT_FLOWS },
	});
	closes.push(built.close);
	built.knowledge.connect({ inStep: async () => {} });
	const { knowledge } = built;
	const dir = built.folder("p1");
	await mkdir(join(dir, "wiki"), { recursive: true });
	await writeFile(join(dir, "wiki", "Home.md"), "# Home\n\nThe wiki.\n");
	const space = { spaceId: sandbox.spaceId, projectId: "p1" };
	await knowledge.tellLearning(NIGHT_SHIFT, {
		...space,
		note: NOTE,
		by: ADA,
		scope: { kind: "flow", flow: "nightly" },
	});
	return {
		knowledge,
		dir,
		space,
		/** What a step at this place is told before it starts. */
		async brief(flow: string, node: string) {
			const session = await knowledge.forSession({
				knowledge: { projectId: "p1" },
				knowledgeAt: { flow, node },
			});
			await session.done();
			return session.contribution.instructions ?? "";
		},
		/** The paths a search for the note's word finds. */
		async found() {
			return (await knowledge.search("p1", "zebras")).map((hit) => hit.path);
		},
		async listed() {
			return (await knowledge.listing("p1")).files.map((file) => file.path);
		},
	};
}

test("a retired note leaves the brief, the page, the index and the search, and a restore brings it back at its scope", async () => {
	const a = await device();
	const kept = "learnings/accepted/flows/nightly/told-person-ada.md";
	const retired = "learnings/retired/flows/nightly/told-person-ada.md";
	expect(await a.brief("nightly", "check")).toContain(`- ${NOTE}`);
	expect(await a.found()).toEqual([kept]);
	const [note] = await a.knowledge.keptLearnings({ projectId: "p1" });
	expect(note).toMatchObject({
		text: NOTE,
		file: kept,
		by: "Ada",
		how: "told",
		scope: { kind: "flow", flow: "nightly" },
		doubt: null,
	});

	await a.knowledge.retireNote(NIGHT_SHIFT, {
		...a.space,
		note: { file: kept, id: note?.id ?? "" },
		by: { id: "person-ben", name: "Ben" },
	});
	expect(await a.brief("nightly", "check")).not.toContain(NOTE);
	expect(await a.found()).toEqual([]);
	expect(await a.listed()).toEqual(["wiki/Home.md"]);
	expect(await readFile(join(a.dir, "INDEX.md"), "utf8")).not.toContain(
		"told-person-ada",
	);
	expect(
		await a.knowledge.read("p1", retired, { maxBytes: 10_000 }),
	).toBeNull();
	expect(await a.knowledge.keptLearnings({ projectId: "p1" })).toEqual([]);
	// It is not deleted: the file says who retired it.
	expect(await readFile(join(a.dir, retired), "utf8")).toContain(
		`- ${NOTE}\n  Told by Ada on `,
	);
	const [gone] = await a.knowledge.retiredLearnings({ projectId: "p1" });
	expect(gone).toMatchObject({
		text: NOTE,
		file: retired,
		retiredBy: "Ben",
		replaced: false,
		scope: { kind: "flow", flow: "nightly" },
	});

	await a.knowledge.restoreNote(NIGHT_SHIFT, {
		...a.space,
		note: { file: retired, id: gone?.id ?? "" },
	});
	expect(await a.brief("nightly", "check")).toContain(`- ${NOTE}`);
	// It is back at its scope: a step of another flow does not get it.
	expect(await a.brief("fixes", "fix")).not.toContain(NOTE);
	expect(await a.found()).toEqual([kept]);
	expect(await a.knowledge.retiredLearnings({ projectId: "p1" })).toEqual([]);
});

test("a moved note reaches the next step of its new scope, and no step of the old one", async () => {
	const a = await device();
	const [note] = await a.knowledge.keptLearnings({ projectId: "p1" });
	await a.knowledge.moveNote(NIGHT_SHIFT, {
		...a.space,
		note: { file: note?.file ?? "", id: note?.id ?? "" },
		scope: { kind: "node", flow: "nightly", node: "review/fix" },
	});
	const moved =
		"learnings/accepted/flows/nightly/nodes/review/fix/told-person-ada.md";
	expect(await readFile(join(a.dir, moved), "utf8")).toContain(
		`- ${NOTE}\n  Told by Ada on `,
	);
	expect(await a.brief("nightly", "review/fix")).toContain(`- ${NOTE}`);
	expect(await a.brief("nightly", "check")).not.toContain(NOTE);
	expect(await a.knowledge.keptLearnings({ projectId: "p1" })).toMatchObject([
		{
			file: moved,
			scope: { kind: "node", flow: "nightly", node: "review/fix" },
		},
	]);
});
