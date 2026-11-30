import { describe, expect, test } from "bun:test";
import {
	fakeMeaning,
	inMemorySearchPorts,
} from "../adapters/out/in-memory-neighbours";
import type { MeaningEmbeddings } from "../domain/meaning";
import { findNoteCloseTo } from "./find-note-close-to";

function embeddings(): MeaningEmbeddings & { calls: number } {
	const model: MeaningEmbeddings & { calls: number } = {
		calls: 0,
		async embedDocuments(texts) {
			model.calls += 1;
			return texts.map((text) => (/kitten/i.test(text) ? [0, 1] : [1, 0]));
		},
		embedQuery: async () => [1, 0],
	};
	return model;
}

const AMONG = [
	{ id: "kitten", text: "A kitten sleeps." },
	{ id: "vehicle", text: "A vehicle is fast." },
];

function setup(on = true) {
	const ports = inMemorySearchPorts();
	const find = findNoteCloseTo({
		index: ports.index,
		meaning: ports.meaning,
		meaningOn: async () => on,
	});
	return { ports, find };
}

describe("findNoteCloseTo", () => {
	test("gives the closest note at the line or above it, and asks the model once", async () => {
		const { ports, find } = setup();
		const model = embeddings();
		ports.meaning.set(fakeMeaning({ embeddings: model, closeNotesAt: 0.78 }));
		const request = { projectId: "p1", text: "The car is fast.", among: AMONG };
		expect(await find(request)).toEqual({ id: "vehicle", similarity: 1 });
		expect(await find(request)).toEqual({ id: "vehicle", similarity: 1 });
		expect(model.calls).toBe(1);
	});

	test("gives null when no note is close", async () => {
		const { ports, find } = setup();
		ports.meaning.set(
			fakeMeaning({ embeddings: embeddings(), closeNotesAt: 0.78 }),
		);
		expect(
			await find({
				projectId: "p1",
				text: "The car is fast.",
				among: [{ id: "kitten", text: "A kitten sleeps." }],
			}),
		).toBeNull();
	});

	test("compares nothing with the setting off, with no measured line, and when the model fails", async () => {
		const off = setup(false);
		const model = embeddings();
		off.ports.meaning.set(
			fakeMeaning({ embeddings: model, closeNotesAt: 0.78 }),
		);
		const request = { projectId: "p1", text: "The car is fast.", among: AMONG };
		expect(await off.find(request)).toBeNull();
		expect(model.calls).toBe(0);

		const unmeasured = setup();
		unmeasured.ports.meaning.set(fakeMeaning({ embeddings: model }));
		expect(await unmeasured.find(request)).toBeNull();

		const broken = setup();
		broken.ports.meaning.set(
			fakeMeaning({
				embeddings: {
					embedDocuments: async () => {
						throw new Error("down");
					},
					embedQuery: async () => [1, 0],
				},
				closeNotesAt: 0.78,
			}),
		);
		expect(await broken.find(request)).toBeNull();
	});
});
