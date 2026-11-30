import { describe, expect, test } from "bun:test";
import type { Refusal } from "@nightshift/refusal";
import { noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { keepTrialNote } from "./keep-trial-note";

const TRIAL = "learnings/trial/flows/nightly/run-1.md";
const KEPT = "learnings/accepted/flows/nightly/run-1.md";
const OLD = "learnings/accepted/flows/nightly/run-0.md";
const HEAD = "# Learnings of run run-1\n\n";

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
		keepTrialNote(ports)({ projectId: "p1", note: { file, id: noteId(text) } });
	return { ports, keep };
}

describe("keepTrialNote", () => {
	test("the note leaves the trial for the same path under accepted, kept by Night Shift", async () => {
		const { ports, keep } = setup();
		expect(await keep("Two.")).toEqual({ replaced: [] });
		expect(ports.folder.read("p1", KEPT)).toBe(
			`${HEAD}- Two.\n  Kept by Night Shift on 2023-11-14.\n`,
		);
		expect(ports.folder.read("p1", TRIAL)).not.toContain("- Two.");
		expect(ports.folder.read("p1", OLD)).toContain("- Use the old port.");
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("a note that replaces a kept note retires that note as replaced", async () => {
		const { ports, keep } = setup();
		const old = { file: OLD, id: noteId("Use the old port.") };
		expect(await keep("Use the new port.")).toEqual({ replaced: [old] });
		expect(ports.folder.read("p1", KEPT)).toBe(
			`${HEAD}- Use the new port.\n  Kept by Night Shift on 2023-11-14.\n`,
		);
		expect(ports.folder.read("p1", OLD)).toBe("- Other.\n");
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-0.md"),
		).toBe(
			"- Use the old port.\n  Kept by Ada on 2023-11-01.\n  Retired by Night Shift on 2023-11-14.\n  Replaced by a newer note.\n",
		);
	});

	test("a kept note that is gone changes nothing: the new note is kept", async () => {
		const { ports, keep } = setup();
		await ports.folder.remove("p1", OLD);
		expect(await keep("Use the new port.")).toEqual({ replaced: [] });
		expect(ports.folder.read("p1", KEPT)).toContain("- Use the new port.");
	});

	test("refuses a note that is no longer on trial: nothing changes", async () => {
		const { ports, keep } = setup();
		const before = new Map(ports.folder.files);
		for (const work of [keep("Three."), keep("Other.", OLD)]) {
			const refusal = await work.then(
				() => null,
				(error: unknown) => error as Refusal,
			);
			expect(refusal?.kind).toBe("not-found");
		}
		expect(ports.folder.files).toEqual(before);
	});
});
