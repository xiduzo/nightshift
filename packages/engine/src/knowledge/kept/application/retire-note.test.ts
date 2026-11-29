import { describe, expect, test } from "bun:test";
import type { Refusal } from "@nightshift/refusal";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { retireNote } from "./retire-note";

/** The use case retireNote, on in-memory adapters. */

const KEPT = "learnings/accepted/flows/nightly/told-ada.md";
const RETIRED = "learnings/retired/flows/nightly/told-ada.md";
const HEAD = "# Learnings people told\n\n";
const TEXT = `${HEAD}- One.\n  Told by Ada on 2023-11-01.\n- Two.\n`;
const BEN = { id: "person-ben", name: "Ben" };

const refusalOf = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(error: unknown) => error as Refusal,
	);

function setup() {
	const ports = inMemoryKeptPorts();
	ports.folder.put("p1", KEPT, TEXT);
	const retire = (id: string, file = KEPT) =>
		retireNote(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			note: { file, id },
			by: BEN,
		});
	return { ports, retire };
}

describe("retireNote", () => {
	test("the note leaves the kept file for the same path under retired, with who retired it", async () => {
		const { ports, retire } = setup();
		await retire(noteId("One."));
		expect(ports.folder.read("p1", KEPT)).toBe(`${HEAD}- Two.\n`);
		expect(ports.folder.read("p1", RETIRED)).toBe(
			`${HEAD.trimEnd()}\n\n- One.\n  Told by Ada on 2023-11-01.\n  Retired by Ben on 2023-11-14.\n`,
		);
		expect(ports.sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("a second note joins the retired file, and a kept file with no note left goes", async () => {
		const { ports, retire } = setup();
		await retire(noteId("One."));
		await retire(noteId("Two."));
		expect(ports.folder.read("p1", KEPT)).toBeUndefined();
		expect(ports.folder.read("p1", RETIRED)).toEndWith(
			"  Retired by Ben on 2023-11-14.\n- Two.\n  Retired by Ben on 2023-11-14.\n",
		);
	});

	test("refuses a note its file no longer has, and a path that is no kept file: nothing changes", async () => {
		const { ports, retire } = setup();
		for (const work of [
			retire(noteId("Three.")),
			retire(noteId("One."), "learnings/accepted/other.md"),
			retire(noteId("One."), "learnings/accepted/../accepted/told-ada.md"),
			retire(noteId("One."), "docs/a.md"),
		]) {
			const refusal = await refusalOf(work);
			expect(refusal?.kind).toBe("not-found");
			expect(refusal?.message).toBe(
				"This note is no longer kept. Someone retired, moved or changed it.",
			);
		}
		expect([...ports.folder.files.keys()]).toEqual([`p1:${KEPT}`]);
		expect(ports.folder.read("p1", KEPT)).toBe(TEXT);
	});

	test("only a role that may start runs retires a note", async () => {
		const { ports } = setup();
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) =>
					retireNote(ports)(actor, {
						spaceId: "space-1",
						projectId: "p1",
						note: { file: KEPT, id: noteId("One.") },
						by: BEN,
					}),
				() => ports.sync.holds,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});
});
