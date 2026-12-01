import { describe, expect, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { inMemoryKeptPorts } from "../adapters/out/in-memory-neighbours";
import { listRetiredLearnings } from "./list-retired-learnings";

describe("listRetiredLearnings", () => {
	test("each retired note with the scope it had, who retired it and why, the last retired first", async () => {
		const ports = inMemoryKeptPorts();
		const files = {
			"learnings/retired/told-ada.md":
				"- Use bun.\n  Told by Ada on 2023-11-01.\n  Retired by Ben on 2023-11-10.\n  Replaced by a newer note.\n",
			"learnings/retired/flows/nightly/run-1.md":
				"- The import needs the VPN.\n  Kept by Ada on 2023-11-02.\n  Retired by Cy on 2023-11-12.\n- By hand.\n",
			"learnings/accepted/told-ada.md": "- Kept.\n",
		};
		for (const [path, text] of Object.entries(files)) {
			await ports.sync.publish("p1", path, text, 1, "here");
		}
		expect(
			await listRetiredLearnings(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
			}),
		).toEqual([
			{
				id: noteId("The import needs the VPN."),
				text: "The import needs the VPN.",
				scope: { kind: "flow", flow: "nightly" },
				by: "Ada",
				how: "kept",
				origin: "learned",
				day: "2023-11-02",
				file: "learnings/retired/flows/nightly/run-1.md",
				retiredBy: "Cy",
				retiredDay: "2023-11-12",
				replaced: false,
				reason: null,
			},
			{
				id: noteId("Use bun."),
				text: "Use bun.",
				scope: { kind: "project" },
				by: "Ada",
				how: "told",
				origin: "told",
				day: "2023-11-01",
				file: "learnings/retired/told-ada.md",
				retiredBy: "Ben",
				retiredDay: "2023-11-10",
				replaced: true,
				reason: "Replaced by a newer note.",
			},
			{
				id: noteId("By hand."),
				text: "By hand.",
				scope: { kind: "flow", flow: "nightly" },
				by: null,
				how: null,
				origin: "learned",
				day: null,
				file: "learnings/retired/flows/nightly/run-1.md",
				retiredBy: null,
				retiredDay: null,
				replaced: false,
				reason: null,
			},
		]);
	});

	test("a project with no retired note has none", async () => {
		const ports = inMemoryKeptPorts();
		expect(
			await listRetiredLearnings(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
			}),
		).toEqual([]);
	});

	test("only a Member of the Space lists the retired notes", async () => {
		const ports = inMemoryKeptPorts();
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				listRetiredLearnings(ports)(actor, {
					spaceId: "space-1",
					projectId: "p1",
				}),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
