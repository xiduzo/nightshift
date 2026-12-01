import { describe, expect, spyOn, test } from "bun:test";
import { allowing } from "../../../access/adapters/out/in-memory-access";
import { NIGHT_SHIFT } from "../../../contract";
import { inMemoryMapPorts } from "../adapters/out/in-memory-neighbours";
import { drawMap } from "./draw-map";

describe("drawMap", () => {
	test("the files the Space lists and the index holds, the questions and the learnings that name a topic", async () => {
		const ports = inMemoryMapPorts();
		const { publish } = ports.sync;
		await publish("p1", "a.md", "Deploys at night. Deploys again.");
		await publish("p1", "INDEX.md", "The index.");
		await publish(
			"p1",
			"learnings/proposed/run-1.md",
			"- Deploy.\n",
			1,
			"host",
		);
		ports.index.put("p1", "a.md", "Deploys at night. Deploys again.");
		ports.index.put("p1", "b.md", "Deploys need care.");
		ports.asked.askedIn.set("p1", [
			{ query: "how to deploy", hits: [{ path: "a.md" }] },
		]);
		const map = await drawMap(ports)(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
		});
		expect(
			map.nodes.filter((node) => node.kind === "file").map((n) => n.path),
		).toEqual(["a.md", "b.md"]);
		expect(map.edges).toContainEqual({
			id: "question:how to deploy->file:a.md",
			source: "question:how to deploy",
			target: "file:a.md",
			kind: "found",
		});
		expect(ports.sync.archive.calls).toEqual([]);
	});

	test("draws again only when what it was drawn from changes, a marked word too", async () => {
		const ports = inMemoryMapPorts();
		const reads = spyOn(ports.index, "forMap");
		const draw = drawMap(ports);
		await draw(NIGHT_SHIFT, { spaceId: "space-1", projectId: "p1" });
		await draw(NIGHT_SHIFT, { spaceId: "space-1", projectId: "p1" });
		expect(reads).toHaveBeenCalledTimes(1);
		ports.notTopics.files.set(
			"p1",
			JSON.stringify({
				version: 1,
				words: [{ word: "deploys", markedAt: 1, by: null }],
			}),
		);
		const map = await draw(NIGHT_SHIFT, {
			spaceId: "space-1",
			projectId: "p1",
		});
		expect(reads).toHaveBeenCalledTimes(2);
		expect(map.notTopics).toEqual(["deploys"]);
		ports.index.put("p1", "new.md", "A new file.");
		await draw(NIGHT_SHIFT, { spaceId: "space-1", projectId: "p1" });
		expect(reads).toHaveBeenCalledTimes(3);
	});

	test("only a Member of the Space gets the Map", async () => {
		const ports = inMemoryMapPorts();
		expect(
			await ports.access.whoMay("space-1", (actor) =>
				drawMap(ports)(actor, { spaceId: "space-1", projectId: "p1" }),
			),
		).toEqual(allowing("viewer", "member", "admin", "owner"));
	});
});
