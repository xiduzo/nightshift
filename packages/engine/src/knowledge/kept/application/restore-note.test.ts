import { describe, expect, test } from "bun:test";
import type { Refusal } from "@nightshift/refusal";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { restoreNote } from "./restore-note";
import { retireNote } from "./retire-note";

/** The use case restoreNote, on in-memory adapters. */

const KEPT = "learnings/accepted/flows/nightly/nodes/review/fix/run-1.md";
const RETIRED = "learnings/retired/flows/nightly/nodes/review/fix/run-1.md";
const TEXT =
	"# Learnings of run run-1\n\n- One.\n  Kept by Ada on 2023-11-01.\n";
const request = (id: string, file = RETIRED) => ({
	spaceId: "space-1",
	projectId: "p1",
	note: { file, id },
});

async function setup() {
	const ports = inMemoryKeptPorts();
	ports.folder.put("p1", KEPT, TEXT);
	await retireNote(ports)(NIGHT_SHIFT, {
		...request(noteId("One."), KEPT),
		by: { id: "person-ben", name: "Ben" },
	});
	return ports;
}

describe("restoreNote", () => {
	test("the note goes back to the file of its scope as it was kept, and the retired file goes", async () => {
		const ports = await setup();
		expect(ports.folder.read("p1", KEPT)).toBeUndefined();
		await restoreNote(ports)(NIGHT_SHIFT, request(noteId("One.")));
		expect(ports.folder.read("p1", KEPT)).toBe(TEXT);
		expect(ports.folder.read("p1", RETIRED)).toBeUndefined();
		expect(ports.sync.holds.slice(-2)).toEqual(["hold p1", "done p1"]);
	});

	test("it joins the notes kept at its scope since", async () => {
		const ports = await setup();
		ports.folder.put("p1", KEPT, "- Newer.");
		await restoreNote(ports)(NIGHT_SHIFT, request(noteId("One.")));
		expect(ports.folder.read("p1", KEPT)).toBe(
			"- Newer.\n- One.\n  Kept by Ada on 2023-11-01.\n",
		);
	});

	test("refuses a note that is no longer retired: nothing changes", async () => {
		const ports = await setup();
		const before = new Map(ports.folder.files);
		for (const work of [
			restoreNote(ports)(NIGHT_SHIFT, request(noteId("Two."))),
			restoreNote(ports)(NIGHT_SHIFT, request(noteId("One."), KEPT)),
		]) {
			const refusal = await work.then(
				() => null,
				(error: unknown) => error as Refusal,
			);
			expect(refusal?.message).toBe(
				"This note is no longer retired. Someone restored it.",
			);
		}
		expect(new Map(ports.folder.files)).toEqual(before);
	});

	test("only a role that may start runs restores a note", async () => {
		const ports = await setup();
		ports.sync.holds.length = 0;
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) => restoreNote(ports)(actor, request(noteId("One."))),
				() => ports.sync.holds,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});
});
