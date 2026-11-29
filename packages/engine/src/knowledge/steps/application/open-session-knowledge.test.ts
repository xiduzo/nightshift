import { describe, expect, spyOn, test } from "bun:test";
import type { AgentEvent } from "@nightshift/agents/types";
import { inMemoryStepsPorts } from "../adapters/out/in-memory-neighbours";
import { noteId } from "../domain/step-notes";
import { openSessionKnowledge } from "./open-session-knowledge";

/** The use case openSessionKnowledge, on in-memory adapters. */

const said = (text: string) =>
	({ type: "text", text }) as unknown as AgentEvent;

async function* stream(...events: AgentEvent[]) {
	yield* events;
}

async function collect<T>(events: AsyncIterable<T>): Promise<T[]> {
	const all: T[] = [];
	for await (const event of events) all.push(event);
	return all;
}

/** Puts a file in the project's folder, as a reconcile leaves it. */
function put(
	ports: ReturnType<typeof inMemoryStepsPorts>,
	path: string,
	text: string,
) {
	ports.folders.put("p1", path, text);
}

/** A note as a person keeps it, on a day of November 2026. */
const kept = (text: string, day: number) =>
	`- ${text}\n  Kept by Ada on 2026-11-${String(day).padStart(2, "0")}.\n`;

describe("openSessionKnowledge", () => {
	test("a request that asks for nothing gets nothing, and holds no folder", async () => {
		const ports = inMemoryStepsPorts();
		const knowledge = await openSessionKnowledge(ports)({ request: {} });
		expect(knowledge.contribution).toEqual({});
		await knowledge.done();
		expect(ports.events).toEqual([]);
	});

	test("an empty folder gives its path alone, unless the node asks for it", async () => {
		const ports = inMemoryStepsPorts();
		const plain = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
		});
		expect(plain.contribution).toEqual({
			env: { NS_KNOWLEDGE: "/knowledge/p1" },
		});
		await plain.done();
		expect(ports.events).toEqual(["hold p1", "scan p1", "done p1"]);
		expect(ports.brief.sessions).toEqual([]);

		ports.events.length = 0;
		const always = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1", always: true } },
		});
		expect(always.contribution).toEqual({
			env: { NS_KNOWLEDGE: "/knowledge/p1" },
			addDirs: ["/knowledge/p1"],
		});
		expect(ports.events).toEqual([
			"hold p1",
			"scan p1",
			"index /knowledge/p1",
			"refresh p1",
		]);
	});

	test("a folder with files: the index after the reconcile, the brief, and the uses before the next event", async () => {
		const ports = inMemoryStepsPorts();
		ports.search.put("p1", "a.md", "A q.");
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
		});
		const [brief] = ports.brief.sessions;
		expect(brief?.folder).toBe("/knowledge/p1");
		expect(brief?.learnings).toBe(false);
		brief?.onUse("p1", { kind: "search", query: "q", hits: [] });
		expect(await collect(knowledge.events(stream(said("one"))))).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: { kind: "search", query: "q", hits: [] },
			},
			said("one"),
		]);
		await brief?.tools.searchKnowledge("p1", "q", 3);
		await knowledge.done();
		expect(ports.events).toEqual([
			"hold p1",
			"scan p1",
			"index /knowledge/p1",
			"refresh p1",
			"search p1",
			"scan p1",
			"done p1",
		]);
	});

	test("a step of a run may propose learnings: its events go through them", async () => {
		const ports = inMemoryStepsPorts();
		ports.search.put("p1", "a.md", "A q.");
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
			step: { runId: "run-1", stepId: "s1" },
		});
		expect(ports.brief.sessions[0]?.learnings).toBe(true);
		const report = {
			type: "report",
			outcome: "pass",
			learnings: ["Run make first."],
		} as AgentEvent;
		expect(await collect(knowledge.events(stream(report)))).toEqual([report]);
		expect(
			ports.learnings.folder.read("p1", "learnings/proposed/run-1.s1.md"),
		).toContain("- Run make first.");
	});

	test("the notes people kept: in the brief, the newest first, and the event names each one before the first event", async () => {
		const ports = inMemoryStepsPorts();
		put(
			ports,
			"learnings/accepted/told-ada.md",
			`# Learnings people told\n\n${kept("Deploys wait for two people.", 16)}`,
		);
		put(ports, "learnings/accepted/run-1.s1.md", kept("Run make first.", 20));
		put(ports, "learnings/proposed/run-2.s1.md", "- Waits for a person.\n");
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
			step: { runId: "run-9", stepId: "s2" },
		});
		expect(ports.brief.sessions[0]?.notes).toEqual([
			"Run make first.",
			"Deploys wait for two people.",
		]);
		expect(await collect(knowledge.events(stream(said("one"))))).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: {
					kind: "notes",
					notes: [
						noteId("Run make first."),
						noteId("Deploys wait for two people."),
					],
					leftOut: 0,
				},
			},
			said("one"),
		]);
	});

	test("more notes than a step gets: the newest 12, and the event counts the rest", async () => {
		const ports = inMemoryStepsPorts();
		put(
			ports,
			"learnings/accepted/told-ada.md",
			Array.from({ length: 14 }, (_, i) => kept(`Note ${i + 1}.`, i + 1)).join(
				"",
			),
		);
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
		});
		const notes = Array.from({ length: 12 }, (_, i) => `Note ${14 - i}.`);
		expect(ports.brief.sessions[0]?.notes).toEqual(notes);
		expect(await collect(knowledge.events(stream()))).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: { kind: "notes", notes: notes.map(noteId), leftOut: 2 },
			},
		]);
	});

	test("no kept note: no note in the brief, and no event", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "wiki/Home.md", "# Home\n\n- A list of the wiki.\n");
		put(ports, "learnings/proposed/run-2.s1.md", "- Waits for a person.\n");
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
		});
		expect(ports.brief.sessions[0]?.notes).toEqual([]);
		expect(await collect(knowledge.events(stream(said("one"))))).toEqual([
			said("one"),
		]);
	});

	test("some folders only: the kept notes when the list has their folder, none when it leaves it out", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "books/a.md", "# A book\n");
		put(ports, "learnings/accepted/told-ada.md", kept("Run make first.", 20));
		const without = await openSessionKnowledge(ports)({
			request: { knowledgeOnly: { projectId: "p1", folders: ["books"] } },
		});
		expect(ports.brief.sessions[0]?.notes).toEqual([]);
		expect(await collect(without.events(stream()))).toEqual([]);

		const withNotes = await openSessionKnowledge(ports)({
			request: {
				knowledgeOnly: {
					projectId: "p1",
					folders: ["books", "learnings/accepted"],
				},
			},
		});
		expect(ports.brief.sessions[1]?.notes).toEqual(["Run make first."]);
		expect(await collect(withNotes.events(stream()))).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: {
					kind: "notes",
					notes: [noteId("Run make first.")],
					leftOut: 0,
				},
			},
		]);
	});

	test("kept notes that cannot be read are left out: the step goes on", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "learnings/accepted/told-ada.md", kept("Run make first.", 20));
		ports.folders.read = async () => {
			throw new Error("no read");
		};
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const knowledge = await openSessionKnowledge(ports)({
				request: { knowledge: { projectId: "p1" } },
			});
			expect(ports.brief.sessions[0]?.notes).toEqual([]);
			expect(await collect(knowledge.events(stream()))).toEqual([]);
		} finally {
			warn.mockRestore();
		}
	});

	test("a folder that cannot be read gives its path alone", async () => {
		const ports = inMemoryStepsPorts();
		ports.folders.scan = async () => {
			throw new Error("no look");
		};
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const knowledge = await openSessionKnowledge(ports)({
				request: { knowledge: { projectId: "p1", always: true } },
			});
			expect(knowledge.contribution).toEqual({
				env: { NS_KNOWLEDGE: "/knowledge/p1" },
			});
			await knowledge.done();
		} finally {
			warn.mockRestore();
		}
		expect(ports.events).toEqual(["hold p1", "done p1"]);
	});

	test("some folders only: a view of them, the tools find nothing else, and done removes the view first", async () => {
		const ports = inMemoryStepsPorts();
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledgeOnly: { projectId: "p1", folders: ["books"] } },
		});
		const [brief] = ports.brief.sessions;
		expect(brief?.folder).toBe("/views/view-1");
		expect(
			await brief?.tools.readKnowledge("p1", "ops/a.md", 100, undefined),
		).toBeNull();
		await brief?.tools.readKnowledge("p1", "books/a.md", 100, undefined);
		await knowledge.done();
		expect(ports.events).toEqual([
			"hold p1",
			"scan p1",
			"view /knowledge/p1 books",
			"refresh p1",
			"read p1 books/a.md",
			"remove /views/view-1",
			"done p1",
		]);
	});

	test("a view that cannot be made gives nothing, never the whole folder", async () => {
		const ports = inMemoryStepsPorts();
		ports.views.make = async () => {
			throw new Error("disk");
		};
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const knowledge = await openSessionKnowledge(ports)({
				request: { knowledgeOnly: { projectId: "p1", folders: ["books"] } },
			});
			expect(knowledge.contribution).toEqual({});
			await knowledge.done();
		} finally {
			warn.mockRestore();
		}
		expect(ports.brief.sessions).toEqual([]);
		expect(ports.events).toEqual([
			"hold p1",
			"scan p1",
			"view /knowledge/p1 books",
			"done p1",
		]);
	});
});
