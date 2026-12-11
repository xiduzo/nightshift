import { describe, expect, spyOn, test } from "bun:test";
import type { AgentEvent } from "@nightshift/agents/types";
import { noteId } from "../../../contract";
import { inMemoryStepsPorts } from "../adapters/out/in-memory-neighbours";
import { openSessionKnowledge } from "./open-session-knowledge";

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

function put(
	ports: ReturnType<typeof inMemoryStepsPorts>,
	path: string,
	text: string,
) {
	ports.folders.put("p1", path, text);
	ports.notes.put("p1", path, text);
}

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
		expect(ports.events).toEqual(["hold p1", "done p1"]);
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
			"index /knowledge/p1",
			"refresh p1",
		]);
	});

	test("a folder with files: the index after the reconcile, the brief, and the uses before the next event", async () => {
		const ports = inMemoryStepsPorts();
		ports.search.put("p1", "a.md", "A q.");
		const refreshes = spyOn(ports.search, "refresh");
		const knowledge = await openSessionKnowledge(ports)({
			request: { knowledge: { projectId: "p1" } },
		});
		await refreshes.mock.results[0]?.value;
		const [brief] = ports.brief.sessions;
		expect(brief?.folder).toBe("/knowledge/p1");
		expect(brief?.holds).toBe("top of the folder (a)");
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
			"index /knowledge/p1",
			"refresh p1",
			"search p1",
			"scan p1",
			"done p1",
		]);
	});

	test("a step reads the folder once before it starts, and writes no state when nothing changed", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "a.md", "A q.");
		const open = openSessionKnowledge(ports);
		await (await open({ request: { knowledge: { projectId: "p1" } } })).done();
		const counted = { reads: 0, states: 0 };
		const { copy, folders } = ports;
		const read = copy.scan.bind(copy);
		const look = folders.scan.bind(folders);
		const keep = copy.writeState.bind(copy);
		copy.scan = (projectId) => {
			counted.reads += 1;
			return read(projectId);
		};
		folders.scan = (projectId) => {
			counted.reads += 1;
			return look(projectId);
		};
		copy.writeState = (projectId, text) => {
			counted.states += 1;
			return keep(projectId, text);
		};

		const knowledge = await open({
			request: { knowledge: { projectId: "p1" } },
		});
		expect(counted).toEqual({ reads: 1, states: 0 });
		await knowledge.done();
		expect(counted).toEqual({ reads: 2, states: 0 });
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
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual([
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
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual(
			notes,
		);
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
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual([]);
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
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual([]);
		expect(ports.brief.sessions[0]?.holds).toBe("books/ (a)");
		expect(await collect(without.events(stream()))).toEqual([]);

		const withNotes = await openSessionKnowledge(ports)({
			request: {
				knowledgeOnly: {
					projectId: "p1",
					folders: ["books", "learnings/accepted"],
				},
			},
		});
		expect(ports.brief.sessions[1]?.notes.map((note) => note.text)).toEqual([
			"Run make first.",
		]);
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

	test("a step of a flow's run: the notes of its node, then of its flow, then of the project", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "learnings/accepted/told-ada.md", kept("Of the project.", 28));
		put(
			ports,
			"learnings/accepted/flows/nightly/run-1.md",
			kept("Of the flow.", 10),
		);
		put(
			ports,
			"learnings/accepted/flows/nightly/nodes/review/fix/run-1.md",
			kept("Of the node, in a Subflow.", 1),
		);
		put(
			ports,
			"learnings/accepted/flows/nightly/nodes/check/run-1.md",
			kept("Of another node.", 27),
		);
		put(
			ports,
			"learnings/accepted/flows/weekly/run-2.md",
			kept("Of another flow.", 29),
		);
		const open = (knowledgeAt?: { flow: string; node: string }) =>
			openSessionKnowledge(ports)({
				request: {
					knowledge: { projectId: "p1" },
					...(knowledgeAt ? { knowledgeAt } : {}),
				},
			});

		const knowledge = await open({ flow: "nightly", node: "review/fix" });
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual([
			"Of the node, in a Subflow.",
			"Of the flow.",
			"Of the project.",
		]);
		expect(await collect(knowledge.events(stream()))).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: {
					kind: "notes",
					notes: [
						noteId("Of the node, in a Subflow."),
						noteId("Of the flow."),
						noteId("Of the project."),
					],
					leftOut: 0,
					flow: "nightly",
					node: "review/fix",
				},
			},
		]);

		await open({ flow: "weekly", node: "fix" });
		expect(ports.brief.sessions[1]?.notes.map((note) => note.text)).toEqual([
			"Of another flow.",
			"Of the project.",
		]);
		await open();
		expect(ports.brief.sessions[2]?.notes.map((note) => note.text)).toEqual([
			"Of the project.",
		]);
		await open({ flow: "../x", node: "fix" });
		expect(ports.brief.sessions[3]?.notes.map((note) => note.text)).toEqual([
			"Of the project.",
		]);
	});

	test("some folders only: the notes of the scopes whose folders the list holds", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "learnings/accepted/told-ada.md", kept("Of the project.", 28));
		put(
			ports,
			"learnings/accepted/flows/nightly/run-1.md",
			kept("Of the flow.", 10),
		);
		put(
			ports,
			"learnings/accepted/flows/nightly/nodes/fix/run-1.md",
			kept("Of the node.", 1),
		);
		const open = (folders: string[]) =>
			openSessionKnowledge(ports)({
				request: {
					knowledgeOnly: { projectId: "p1", folders },
					knowledgeAt: { flow: "nightly", node: "fix" },
				},
			});
		await open(["learnings/accepted"]);
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual([
			"Of the node.",
			"Of the flow.",
			"Of the project.",
		]);
		await open(["learnings/accepted/flows/nightly"]);
		expect(ports.brief.sessions[1]?.notes.map((note) => note.text)).toEqual([
			"Of the node.",
			"Of the flow.",
		]);
		await open(["books"]);
		expect(ports.brief.sessions[2]?.notes.map((note) => note.text)).toEqual([]);
	});

	test("what a step of a flow's run proposes to learn is for that flow", async () => {
		const ports = inMemoryStepsPorts();
		ports.search.put("p1", "a.md", "A q.");
		const knowledge = await openSessionKnowledge(ports)({
			request: {
				knowledge: { projectId: "p1" },
				knowledgeAt: { flow: "nightly", node: "fix" },
			},
			step: { runId: "run-1", stepId: "s1" },
		});
		const report = {
			type: "report",
			outcome: "pass",
			learnings: ["Run make first."],
		} as AgentEvent;
		const events = await collect(knowledge.events(stream(report)));
		expect(
			ports.learnings.folder.read(
				"p1",
				"learnings/trial/flows/nightly/run-1.s1.md",
			),
		).toEndWith("- Run make first.\n  On trial since 2023-11-14.\n");
		expect(events).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: {
					kind: "changed",
					note: noteId("Run make first."),
					change: "trial-started",
					scope: { kind: "flow", flow: "nightly" },
					file: "learnings/trial/flows/nightly/run-1.s1.md",
				},
			},
			report,
		]);
	});

	test("the note with the better record comes first, and a record that cannot be read gives the newest first", async () => {
		const ports = inMemoryStepsPorts();
		put(
			ports,
			"learnings/accepted/told-ada.md",
			`${kept("Old, and it helped.", 2)}${kept("New.", 20)}`,
		);
		ports.records.of.set(noteId("Old, and it helped."), {
			given: 3,
			helped: 2,
			wrong: 0,
			reported: 3,
		});
		const open = () =>
			openSessionKnowledge(ports)({
				request: { knowledge: { projectId: "p1" } },
			});
		await open();
		expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual([
			"Old, and it helped.",
			"New.",
		]);
		ports.records.fail = new Error("no log");
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			await open();
		} finally {
			warn.mockRestore();
		}
		expect(ports.brief.sessions[1]?.notes.map((note) => note.text)).toEqual([
			"New.",
			"Old, and it helped.",
		]);
	});

	test("kept notes that cannot be read are left out: the step goes on", async () => {
		const ports = inMemoryStepsPorts();
		put(ports, "learnings/accepted/told-ada.md", kept("Run make first.", 20));
		ports.notes.fail(new Error("no read"));
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const knowledge = await openSessionKnowledge(ports)({
				request: { knowledge: { projectId: "p1" } },
			});
			expect(ports.brief.sessions[0]?.notes.map((note) => note.text)).toEqual(
				[],
			);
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
		ports.copy.scan = ports.folders.scan;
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
			"view /knowledge/p1 books",
			"done p1",
		]);
	});

	test("a note on trial: in the brief with its short id, and the kept note it replaces is not", async () => {
		const ports = inMemoryStepsPorts();
		const old = noteId("Use the old port.");
		put(
			ports,
			"learnings/accepted/flows/nightly/run-0.md",
			`${kept("Use the old port.", 10)}${kept("Run make first.", 11)}`,
		);
		put(
			ports,
			"learnings/trial/flows/nightly/run-1.md",
			`- Use the new port.\n  On trial since 2026-11-20.\n  Replaces the kept note ${old}.\n`,
		);
		const request = {
			knowledge: { projectId: "p1" },
			knowledgeAt: { flow: "nightly", node: "fix" },
		};
		const knowledge = await openSessionKnowledge(ports)({
			request,
			step: { runId: "run-9", stepId: "s2" },
		});
		const fresh = noteId("Use the new port.");
		const make = noteId("Run make first.");
		expect(ports.brief.sessions[0]?.notes).toEqual([
			{
				id: fresh.slice(0, 6),
				text: "Use the new port.",
				day: "2026-11-20",
				trial: true,
			},
			{
				id: make.slice(0, 6),
				text: "Run make first.",
				day: "2026-11-11",
				trial: false,
			},
		]);
		const report = {
			type: "report",
			outcome: "pass",
			summary: "",
			helped: [make.slice(0, 6)],
			wrong: [fresh.slice(0, 6), old.slice(0, 6)],
		} as AgentEvent;
		const at = { flow: "nightly", node: "fix" };
		expect(await collect(knowledge.events(stream(report)))).toEqual([
			{
				type: "knowledge",
				projectId: "p1",
				use: { kind: "notes", notes: [fresh, make], leftOut: 0, ...at },
			},
			{
				type: "knowledge",
				projectId: "p1",
				use: { kind: "judged", helped: [make], wrong: [fresh], ...at },
			},
			report,
		]);
		await openSessionKnowledge(ports)({
			request: {
				knowledgeOnly: { projectId: "p1", folders: ["books"] },
				knowledgeAt: at,
			},
		});
		expect(ports.brief.sessions[1]?.notes).toEqual([]);
	});

	test("a file tool call that names the folder is a use by file, in a view too", async () => {
		const ports = inMemoryStepsPorts();
		ports.folders.put("p1", "books/a.md", "A q.");
		const call = (name: string, input: unknown) =>
			({ type: "tool-end", toolCallId: "t", name, input }) as AgentEvent;
		const open = openSessionKnowledge(ports);
		const all = await open({ request: { knowledge: { projectId: "p1" } } });
		const cat = { command: ["bash", "-lc", "cat /knowledge/p1/books/a.md"] };
		const read = { file_path: "/knowledge/p1/INDEX.md" };
		const events = stream(call("Read", read), call("shell", cat));
		const byFile = (path: string, found: boolean): unknown => ({
			type: "knowledge",
			projectId: "p1",
			use: { kind: "read", path, found, way: "file" },
		});
		const uses: unknown[] = (await collect(all.events(events))).filter(
			(event) => event.type === "knowledge",
		);
		expect(uses).toEqual([
			byFile("INDEX.md", false),
			byFile("books/a.md", true),
		]);
		const view = await open({
			request: { knowledgeOnly: { projectId: "p1", folders: ["books"] } },
		});
		const grep = { path: `${ports.brief.sessions[1]?.folder}/books` };
		const seen: unknown[] = await collect(
			view.events(stream(call("grep", grep))),
		);
		expect(seen).toEqual([byFile("books", false), call("grep", grep)]);
	});
});
