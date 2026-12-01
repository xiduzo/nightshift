import { describe, expect, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { keptPorts } from "../test-support";
import { listNoteMoments } from "./list-note-moments";

const NOW = 1_700_000_000_000;
const BUN = noteId("Use bun.");

async function setup(files: Record<string, string>) {
	const ports = await keptPorts();
	for (const [path, text] of Object.entries(files)) {
		await ports.sync.publish("p1", path, text, NOW, "here");
	}
	const ran = async (
		runId: string,
		flowName: string | null,
		at: number,
		notes: string[],
	) => {
		await ports.ran({ runId, projectId: "p1", flowName, at });
		await ports.given({
			projectId: "p1",
			at: at + 5,
			runId,
			stepId: "s1",
			notes,
		});
	};
	return {
		ports,
		ran,
		list: () =>
			listNoteMoments(ports)(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
			}),
	};
}

describe("listNoteMoments", () => {
	test("the moment of a note in a flow is the start of the first run of that flow that got it", async () => {
		const { ran, list } = await setup({
			"learnings/accepted/told-ada.md": "- Use bun.\n- Ask first.\n",
		});
		await ran("run-1", "nightly", 1_000, []);
		await ran("run-3", "nightly", 3_000, [BUN]);
		await ran("run-2", "nightly", 2_000, [BUN, noteId("Ask first.")]);
		await ran("run-4", "weekly", 4_000, [BUN]);
		await ran("run-0", null, 500, [BUN]);
		expect(await list()).toEqual(
			[
				{
					id: noteId("Ask first."),
					text: "Ask first.",
					flow: "nightly",
					at: 2_000,
				},
				{ id: BUN, text: "Use bun.", flow: "nightly", at: 2_000 },
				{ id: BUN, text: "Use bun.", flow: "weekly", at: 4_000 },
			].sort(
				(a, b) => a.id.localeCompare(b.id) || a.flow.localeCompare(b.flow),
			),
		);
	});

	test("a note that is not kept, and a note no run got, have no moment", async () => {
		const { ran, list } = await setup({
			"learnings/accepted/told-ada.md": "- Use bun.\n",
			"learnings/retired/told-ada.md": "- Retired.\n",
		});
		await ran("run-1", "nightly", 1_000, [noteId("Retired.")]);
		expect(await list()).toEqual([]);
	});

	test("a project with no kept note has none, and the log is not read", async () => {
		const { ports } = await setup({});
		const noteUses = { firstRuns: () => Promise.reject("read") };
		expect(
			await listNoteMoments({ ...ports, noteUses })(NIGHT_SHIFT, {
				spaceId: "space-1",
				projectId: "p1",
			}),
		).toEqual([]);
	});

	test("only a Member of the Space reads the moments of the kept notes", async () => {
		const ports = await keptPorts();
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				listNoteMoments(ports)(actor, { spaceId: "space-1", projectId: "p1" }),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
