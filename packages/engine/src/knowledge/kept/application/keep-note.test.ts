import { describe, expect, test } from "bun:test";
import type { Refusal } from "@nightshift/refusal";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { keepNote } from "./keep-note";

const TRIAL = "learnings/trial/flows/nightly/run-1.md";
const KEPT = "learnings/accepted/flows/nightly/run-1.md";
const OLD = "learnings/accepted/flows/nightly/run-0.md";
const HEAD = "# Learnings of run run-1\n\n";
const BEN = { id: "person-ben", name: "Ben" };

const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error as Refusal,
	);

function setup() {
	const ports = inMemoryKeptPorts();
	ports.folder.put(
		"p1",
		TRIAL,
		`${HEAD}- Use the new port.\n  On trial since 2023-11-10.\n  Replaces the kept note ${noteId("Use the old port.")}.\n- Two.\n  On trial since 2023-11-10.\n`,
	);
	ports.folder.put(
		"p1",
		OLD,
		"- Use the old port.\n  Kept by Ada on 2023-11-01.\n- Other.\n",
	);
	const keep = (text: string, file = TRIAL) =>
		keepNote(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			note: { file, id: noteId(text) },
			by: BEN,
		});
	return { ports, keep };
}

describe("keepNote", () => {
	test("a person ends the trial: the note is kept under the same path, with who kept it", async () => {
		const { ports, keep } = setup();
		await keep("Two.");
		expect(ports.folder.read("p1", KEPT)).toBe(
			`${HEAD}- Two.\n  Kept by Ben on 2023-11-14.\n`,
		);
		expect(ports.folder.read("p1", TRIAL)).not.toContain("- Two.");
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("a note that replaces a kept note retires that note as replaced", async () => {
		const { ports, keep } = setup();
		await keep("Use the new port.");
		expect(ports.folder.read("p1", OLD)).toBe("- Other.\n");
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-0.md"),
		).toBe(
			"- Use the old port.\n  Kept by Ada on 2023-11-01.\n  Retired by Ben on 2023-11-14.\n  Replaced by a newer note.\n",
		);
	});

	test("refuses a note that is no longer on trial: nothing changes", async () => {
		const { ports, keep } = setup();
		const before = new Map(ports.folder.files);
		for (const work of [keep("Three."), keep("Other.", OLD)]) {
			expect((await refusalOf(work))?.kind).toBe("not-found");
		}
		expect(ports.folder.files).toEqual(before);
	});

	test("only a role that may start runs keeps a note", async () => {
		const { ports } = setup();
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) =>
					keepNote(ports)(actor, {
						spaceId: "space-1",
						projectId: "p1",
						note: { file: TRIAL, id: noteId("Two.") },
						by: BEN,
					}),
				() => ports.sync.holds,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});
});
