import { describe, expect, test } from "bun:test";
import type { Refusal } from "@nightshift/refusal";
import { noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { retireNoteByRule } from "./retire-note-by-rule";

const TRIAL = "learnings/trial/flows/nightly/run-1.md";
const KEPT = "learnings/accepted/flows/nightly/run-0.md";
const TOLD = "learnings/accepted/told-ada.md";
const WRONG = "Steps reported it wrong.";

function setup() {
	const ports = inMemoryKeptPorts();
	ports.folder.put(
		"p1",
		TRIAL,
		`- Use the new port.\n  On trial since 2023-11-10.\n  Replaces the kept note ${noteId("Use the old port.")}.\n`,
	);
	ports.folder.put(
		"p1",
		KEPT,
		"- Use the old port.\n  Kept by Ada on 2023-11-01.\n",
	);
	ports.folder.put(
		"p1",
		TOLD,
		"- Deploys wait for two people.\n  Told by Ada on 2023-11-01.\n",
	);
	const retire = (text: string, file: string, reason = WRONG) =>
		retireNoteByRule(ports)({
			projectId: "p1",
			note: { file, id: noteId(text) },
			reason,
		});
	const refusalOf = (work: Promise<unknown>) =>
		work.then(
			() => null,
			(error: unknown) => error as Refusal,
		);
	return { ports, retire, refusalOf };
}

describe("retireNoteByRule", () => {
	test("a file that holds the same note twice loses both copies, and the note is retired once", async () => {
		const { ports, retire } = setup();
		const twice = "learnings/accepted/flows/nightly/run-2.md";
		ports.folder.put(
			"p1",
			twice,
			"- Use port 80.\n  Kept by Ada on 2023-11-01.\n- Run make first.\n- Use port 80.\n  Kept by Ada on 2023-11-02.\n",
		);
		await retire("Use port 80.", twice);
		expect(ports.folder.read("p1", twice)).toBe("- Run make first.\n");
		const retired = ports.folder.read(
			"p1",
			"learnings/retired/flows/nightly/run-2.md",
		);
		expect(retired?.match(/Use port 80\./g)).toHaveLength(1);
	});

	test("a note on trial goes to retired with the reason, and the kept note it replaced continues", async () => {
		const { ports, retire } = setup();
		await retire("Use the new port.", TRIAL);
		expect(ports.folder.read("p1", TRIAL)).toBeUndefined();
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-1.md"),
		).toBe(
			`- Use the new port.\n  Retired by Night Shift on 2023-11-14.\n  ${WRONG}\n`,
		);
		expect(ports.folder.read("p1", KEPT)).toContain("- Use the old port.");
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("a kept note that Night Shift learned goes too, with who kept it", async () => {
		const { ports, retire } = setup();
		await retire("Use the old port.", KEPT, "No step got it in 30 days.");
		expect(
			ports.folder.read("p1", "learnings/retired/flows/nightly/run-0.md"),
		).toBe(
			"- Use the old port.\n  Kept by Ada on 2023-11-01.\n  Retired by Night Shift on 2023-11-14.\n  No step got it in 30 days.\n",
		);
	});

	test("refuses a note that a person told, and a note that is gone: nothing changes", async () => {
		const { ports, retire, refusalOf } = setup();
		const before = new Map(ports.folder.files);
		const told = await refusalOf(retire("Deploys wait for two people.", TOLD));
		expect(told?.kind).toBe("invalid");
		expect(told?.message).toBe(
			"A person told this note. Only a person retires it.",
		);
		expect((await refusalOf(retire("Three.", TRIAL)))?.kind).toBe("not-found");
		expect((await refusalOf(retire("Three.", KEPT)))?.kind).toBe("not-found");
		expect(ports.folder.files).toEqual(before);
	});
});
