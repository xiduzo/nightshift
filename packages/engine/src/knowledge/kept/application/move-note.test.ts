import { describe, expect, test } from "bun:test";
import type { LearningScope } from "@nightshift/flows";
import type { Refusal } from "@nightshift/refusal";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { OF_FLOW, OF_NODE, PROJECT_FLOWS } from "../test-support";
import { moveNote } from "./move-note";

/** The use case moveNote, on in-memory adapters. */

/** A note of a flow that the project no longer has: it got another name. */
const STRANDED = "learnings/accepted/flows/old-name/run-1.md";
const HEAD = "# Learnings of run run-1\n\n";
const TEXT = `${HEAD}- One.\n  Kept by Ada on 2023-11-01.\n- Two.\n`;

function setup() {
	const ports = inMemoryKeptPorts();
	ports.flows.sources.set("p1", PROJECT_FLOWS);
	ports.folder.put("p1", STRANDED, TEXT);
	const move = (scope: LearningScope, id = noteId("One."), file = STRANDED) =>
		moveNote(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			note: { file, id },
			scope,
		});
	return { ports, move };
}

const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error as Refusal,
	);

describe("moveNote", () => {
	test("the note goes to the file of the same name in the folder of the new scope, with who kept it", async () => {
		const { ports, move } = setup();
		await move(OF_FLOW);
		expect(ports.folder.read("p1", STRANDED)).toBe(`${HEAD}- Two.\n`);
		expect(
			ports.folder.read("p1", "learnings/accepted/flows/nightly/run-1.md"),
		).toBe(`${HEAD}- One.\n  Kept by Ada on 2023-11-01.\n`);
		await move(OF_NODE, noteId("Two."));
		expect(ports.folder.read("p1", STRANDED)).toBeUndefined();
		expect(
			ports.folder.read(
				"p1",
				"learnings/accepted/flows/nightly/nodes/review/fix/run-1.md",
			),
		).toBe(`${HEAD}- Two.\n`);
		expect(ports.sync.holds).toEqual([
			"hold p1",
			"done p1",
			"hold p1",
			"done p1",
		]);
	});

	test("a note moves to the project, and one that is at the scope stays", async () => {
		const { ports, move } = setup();
		await move({ kind: "project" });
		const kept = "learnings/accepted/run-1.md";
		expect(ports.folder.read("p1", kept)).toContain("- One.");
		const before = new Map(ports.folder.files);
		await move({ kind: "project" }, noteId("One."), kept);
		expect(new Map(ports.folder.files)).toEqual(before);
	});

	test("refuses a scope the project does not have, and a note that is gone: nothing changes", async () => {
		const { ports, move } = setup();
		const unknown = await refusalOf(move({ kind: "flow", flow: "weekly" }));
		expect(unknown?.message).toBe(
			'This project has no flow "weekly". Choose a flow of the project, or the project.',
		);
		for (const work of [
			move(OF_FLOW, noteId("Three.")),
			move(OF_FLOW, noteId("One."), "learnings/retired/run-1.md"),
		]) {
			expect((await refusalOf(work))?.message).toBe(
				"This note is no longer kept. Someone retired, moved or changed it.",
			);
		}
		expect([...ports.folder.files.keys()]).toEqual([`p1:${STRANDED}`]);
		expect(ports.folder.read("p1", STRANDED)).toBe(TEXT);
	});

	test("only a role that may start runs moves a note", async () => {
		const { ports } = setup();
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) =>
					moveNote(ports)(actor, {
						spaceId: "space-1",
						projectId: "p1",
						note: { file: STRANDED, id: noteId("One.") },
						scope: OF_FLOW,
					}),
				() => ports.sync.holds,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});
});
