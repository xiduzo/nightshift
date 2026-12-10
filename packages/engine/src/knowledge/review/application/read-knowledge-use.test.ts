import { describe, expect, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import { reviewPorts } from "../test-support";
import { readKnowledgeUse } from "./read-knowledge-use";

const DAY = 24 * 60 * 60 * 1000;

describe("readKnowledgeUse", () => {
	test("how often runs read each file in 90 days by each way, and the listed files no run used lately", async () => {
		const ports = await reviewPorts();
		const now = 200 * DAY;
		ports.setNow(now);
		await ports.sync.publish("p1", "used.md", "Used.");
		await ports.sync.publish("p1", "idle.md", "Idle.");
		await ports.logUse("p1", {
			type: "KnowledgeRead",
			at: now - DAY,
			runId: "run-1",
			stepId: "s",
			payload: { path: "used.md", found: true },
		});
		await ports.logUse("p1", {
			type: "KnowledgeRead",
			at: now - DAY,
			runId: "run-1",
			stepId: "s",
			payload: { path: "", found: false, way: "file" },
		});
		await ports.logUse("p1", {
			type: "KnowledgeRead",
			at: now - 2 * DAY,
			runId: "run-1",
			stepId: "s",
			payload: { path: "used.md", found: true, way: "file" },
		});
		const { files, use } = await readKnowledgeUse(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
		});
		expect(files.map((file) => file.path)).toEqual(["idle.md", "used.md"]);
		expect(use).toEqual({
			since: now - 90 * DAY,
			unusedDays: 30,
			runsUsedIt: true,
			ways: { searches: 0, reads: 1, byFile: 2 },
			files: [
				{
					path: "used.md",
					found: 0,
					read: 2,
					lastAt: now - DAY,
					lastRunAt: now - DAY,
				},
			],
			unused: ["idle.md"],
		});
		expect(ports.reads).toEqual([
			{ projectId: "p1", limit: 20_000, since: now - 90 * DAY },
		]);
	});

	test("only a Member of the Space reads how agents used the files", async () => {
		const ports = await reviewPorts();
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				readKnowledgeUse(ports)(actor, { spaceId: "space-1", projectId: "p1" }),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
