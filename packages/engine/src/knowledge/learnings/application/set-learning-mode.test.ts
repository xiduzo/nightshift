import { describe, expect, test } from "bun:test";
import {
	allowing,
	inMemoryAccess,
} from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT, noteId } from "../../../contract";
import { inMemoryKnowledgeDocuments } from "../../sync/adapters/out/in-memory-knowledge-documents";
import { inMemorySync } from "../../sync/adapters/out/in-memory-sync";
import { inMemoryLearningFolder } from "../adapters/out/in-memory-learning-folder";
import { proposeLearnings } from "./propose-learnings";
import { setLearningMode } from "./set-learning-mode";

const TRIAL = "learnings/trial/flows/nightly/run-1.md";
const WAITING = "learnings/proposed/run-1.md";

function setup() {
	const folder = inMemoryLearningFolder();
	const documents = inMemoryKnowledgeDocuments();
	const sync = inMemorySync();
	const ports = {
		access: inMemoryAccess(),
		documents,
		folder,
		holds: sync.reconciler,
		propose: proposeLearnings({ folder }),
	};
	folder.put("p1", TRIAL, "- Two.\n  On trial since 2023-11-10.\n");
	const set = (mode: "off" | "ask" | "auto") =>
		setLearningMode(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
			mode,
		});
	return { folder, ports, set, sync };
}

describe("setLearningMode", () => {
	test("chooses how the project learns from its runs", async () => {
		const { ports, set } = setup();
		const mode = async (projectId: string) =>
			(await ports.documents.open(projectId)).learningMode();
		await set("off");
		expect(await mode("p1")).toBe("off");
		await set("ask");
		expect(await mode("p1")).toBe("ask");
		expect(ports.documents.changes).toEqual(["p1", "p1"]);
	});

	for (const mode of ["ask", "off"] as const) {
		test(`from auto to ${mode}, each note on trial waits for a person`, async () => {
			const { folder, set } = setup();
			await set(mode);
			expect(folder.read("p1", TRIAL)).toBeUndefined();
			expect(folder.read("p1", WAITING)).toContain(
				"- Two.\n  For the flow nightly.\n  Waits for a person: the project no longer learns in the mode auto.\n",
			);
		});
	}

	test("a note that waits keeps its scope and its change, and the folder is held", async () => {
		const { folder, set, sync } = setup();
		const old = noteId("Use the old port.");
		folder.put(
			"p1",
			TRIAL,
			`# Learnings of run run-1\n\n- Use the new port.\n  On trial since 2023-11-10.\n  Replaces the kept note ${old}.\n- Two.\n  On trial since 2023-11-10.\n`,
		);
		folder.put(
			"p1",
			"learnings/trial/flows/nightly/nodes/check/run-2.step-1.md",
			"- Three.\n  On trial since 2023-11-11.\n",
		);
		await set("ask");
		expect(await folder.paths("p1", "learnings/trial")).toEqual([]);
		expect(folder.read("p1", WAITING)).toBe(
			[
				"# Learnings of run run-1",
				"",
				"What Night Shift learned from run run-1.",
				"",
				"- Use the new port.",
				"  For the flow nightly.",
				`  Replaces the kept note ${old}.`,
				"  Waits for a person: the project no longer learns in the mode auto.",
				"- Two.",
				"  For the flow nightly.",
				"  Waits for a person: the project no longer learns in the mode auto.",
				"",
			].join("\n"),
		);
		expect(folder.read("p1", "learnings/proposed/run-2.step-1.md")).toContain(
			"- Three.\n  For the node check of the flow nightly.\n  Waits for a person: the project no longer learns in the mode auto.\n",
		);
		expect(sync.holds).toEqual(["hold p1", "done p1"]);
	});

	test("a mode that stays auto, or was not auto, leaves the notes on trial", async () => {
		const { folder, set } = setup();
		await set("auto");
		expect(folder.read("p1", TRIAL)).toContain("- Two.");
		await set("ask");
		folder.put("p1", TRIAL, "- Three.\n  On trial since 2023-11-12.\n");
		await set("off");
		await set("auto");
		expect(folder.read("p1", TRIAL)).toContain("- Three.");
		expect(folder.read("p1", WAITING)).not.toContain("- Three.");
	});

	test("owners, admins and members may, and nobody else", async () => {
		const { ports } = setup();
		expect(
			await ports.access.whoMay(
				"space-1",
				(actor) =>
					setLearningMode(ports)(actor, {
						spaceId: "space-1",
						projectId: "p1",
						mode: "off",
					}),
				() => ports.documents.changes,
			),
		).toEqual(allowing("owner", "admin", "member"));
	});
});
