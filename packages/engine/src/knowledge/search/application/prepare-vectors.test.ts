import { describe, expect, spyOn, test } from "bun:test";
import {
	fakeMeaning,
	inMemorySearchPorts,
} from "../adapters/out/in-memory-neighbours";
import {
	createVectorStates,
	RETRY_MS,
	type VectorPreparationEvent,
	type VectorPreparationState,
} from "../domain/vector-states";
import { prepareVectors } from "./prepare-vectors";

function preparePorts(on = true) {
	const ports = inMemorySearchPorts();
	const events: VectorPreparationEvent[] = [];
	const wake: (() => void)[] = [];
	const states = createVectorStates((event) => {
		events.push(event);
		for (const resolve of wake.splice(0)) resolve();
	});
	const time = { now: 1_000 };
	return {
		...ports,
		states,
		events,
		time,
		prepare: prepareVectors({
			index: ports.index,
			indexing: ports.vectorIndexing,
			meaning: ports.meaning,
			meaningOn: async () => on,
			states,
			clock: () => time.now,
		}),
		async until(projectId: string, state: VectorPreparationState) {
			while (states.stateOf(projectId) !== state) {
				await new Promise<void>((resolve) => wake.push(resolve));
			}
		},
	};
}

describe("prepareVectors", () => {
	test("goes from idle through the queue to ready, on the clock, and indexes every section", async () => {
		const t = preparePorts();
		t.meaning.set(fakeMeaning());
		await t.index.open();
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["A car.", ""] });
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		expect(t.events.map((e) => [e.from, e.to, e.at])).toEqual([
			["idle", "queued", 1_000],
			["queued", "preparing", 1_000],
			["preparing", "ready", 1_000],
		]);
		expect(t.vectorIndexing.calls).toEqual([
			{ projectId: "p1", model: "fake-model", ids: ["a.md#0"] },
		]);
		expect(t.index.warmed).toEqual(["p1"]);
	});

	test("queues nothing without a model or an open index, and a ready project stays", async () => {
		const t = preparePorts();
		await t.index.open();
		t.prepare({ projectId: "p1" });
		t.meaning.set(fakeMeaning());
		t.index.close();
		t.prepare({ projectId: "p1" });
		expect(t.events).toEqual([]);
		await t.index.open();
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		t.prepare({ projectId: "p1" });
		expect(t.events).toHaveLength(3);
	});

	test("goes back to idle when the setting is off or the model is not ready", async () => {
		const t = preparePorts(false);
		t.meaning.set(fakeMeaning());
		await t.index.open();
		t.prepare({ projectId: "p1" });
		await t.until("p1", "idle");
		expect(t.events.map((e) => e.to)).toEqual(["queued", "idle"]);
		expect(t.vectorIndexing.calls).toEqual([]);
	});

	test("says failed, and tries again only after RETRY_MS", async () => {
		const t = preparePorts();
		t.meaning.set(fakeMeaning());
		await t.index.open();
		t.vectorIndexing.failNext(new Error("Ollama stopped."));
		const warned = spyOn(console, "warn").mockImplementation(() => {});
		try {
			t.prepare({ projectId: "p1" });
			await t.until("p1", "failed");
		} finally {
			warned.mockRestore();
		}
		t.time.now += RETRY_MS - 1;
		t.prepare({ projectId: "p1" });
		expect(t.states.stateOf("p1")).toBe("failed");
		t.time.now += 1;
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		expect(t.vectorIndexing.calls).toHaveLength(2);
	});

	test("prepares again when the sections changed while it ran", async () => {
		const t = preparePorts();
		t.meaning.set(fakeMeaning());
		await t.index.open();
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["A car."] });
		const index = t.vectorIndexing.index.bind(t.vectorIndexing);
		let once = true;
		t.vectorIndexing.index = async (...args) => {
			if (once) {
				once = false;
				t.states.sectionsChanged("p1", t.time.now);
			}
			return index(...args);
		};
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		expect(t.events.map((e) => e.to)).toEqual([
			"queued",
			"preparing",
			"idle",
			"queued",
			"preparing",
			"ready",
		]);
	});

	test("after a change gives only the changed and the gone files, and a failed round leaves them behind", async () => {
		const t = preparePorts();
		t.meaning.set(fakeMeaning());
		await t.index.open();
		t.index.seed("p1", { path: "a.md", title: "A", texts: ["A car."] });
		t.index.seed("p1", { path: "b.md", title: "B", texts: ["A kitten."] });
		t.index.seed("p1", { path: "c.md", title: "C", texts: ["Money."] });
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		expect(t.vectorIndexing.count("p1")).toBe(3);

		t.index.seed("p1", {
			path: "a.md",
			title: "A",
			texts: ["A car.", "A cat."],
			sha256: "sha-a2",
		});
		t.index.removeFiles([t.index.files("p1").get("c.md") as never]);
		t.vectorIndexing.failNext(new Error("Ollama stopped."));
		const warned = spyOn(console, "warn").mockImplementation(() => {});
		try {
			t.states.sectionsChanged("p1", t.time.now);
			t.prepare({ projectId: "p1" });
			await t.until("p1", "failed");
		} finally {
			warned.mockRestore();
		}
		t.time.now += RETRY_MS;
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		expect(t.vectorIndexing.calls.map((call) => call.ids)).toEqual([
			["a.md#0", "b.md#0", "c.md#0"],
			["a.md#0", "a.md#1"],
			["a.md#0", "a.md#1"],
		]);
		expect(t.vectorIndexing.count("p1")).toBe(3);
		expect(t.index.sectionsToEmbed("p1")).toMatchObject({
			files: [],
			gone: [],
			sections: [],
		});
	});

	test("marks nothing as done when the model changed while it ran", async () => {
		const t = preparePorts();
		t.meaning.set(fakeMeaning());
		await t.index.open();
		t.index.seed("p1", { path: "a.md", title: "A", texts: ["A car."] });
		const index = t.vectorIndexing.index.bind(t.vectorIndexing);
		t.vectorIndexing.index = async (...args) => {
			await index(...args);
			t.index.vectorsFor("p1", {
				model: "other-model",
				embeddings: args[1].embeddings,
			});
		};
		t.prepare({ projectId: "p1" });
		await t.until("p1", "ready");
		expect(t.index.sectionsToEmbed("p1")).toMatchObject({
			whole: true,
			files: [{ path: "a.md" }],
		});
	});
});
