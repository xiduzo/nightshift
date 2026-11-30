import { describe, expect, test } from "bun:test";
import { isOutsideRead, readOutsideText, routeNote } from "./route";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const NODE = { kind: "node", flow: "nightly", node: "fix" } as const;
const PROJECT = { kind: "project" } as const;
const OLD = "0123456789abcdef";
const auto = { mode: "auto", readOutside: false, target: null } as const;

describe("routeNote", () => {
	test("in the mode ask, every note waits for a person, with no reason", () => {
		for (const scope of [FLOW, NODE, PROJECT]) {
			expect(routeNote({ scope }, { ...auto, mode: "ask" })).toEqual({
				to: "proposed",
			});
		}
	});

	test("in the mode auto, a new note of a flow or a node goes on trial", () => {
		expect(routeNote({ scope: FLOW }, auto)).toEqual({ to: "trial" });
		expect(routeNote({ scope: NODE }, auto)).toEqual({ to: "trial" });
	});

	test("a note that replaces a learned note of a flow goes on trial too", () => {
		expect(
			routeNote(
				{ scope: FLOW, change: { kind: "replaces", id: OLD } },
				{ ...auto, target: "learned" },
			),
		).toEqual({ to: "trial" });
	});

	test("a run that read text from outside makes every note wait, before any other reason", () => {
		expect(
			routeNote(
				{ scope: PROJECT, change: { kind: "replaces", id: OLD } },
				{ ...auto, readOutside: true, target: "told" },
			),
		).toEqual({ to: "proposed", waits: "outside-text" });
	});

	test("a change to a note that a person told waits", () => {
		for (const kind of ["replaces", "retires"] as const) {
			expect(
				routeNote(
					{ scope: FLOW, change: { kind, id: OLD } },
					{ ...auto, target: "told" },
				),
			).toEqual({ to: "proposed", waits: "told-note" });
		}
	});

	test("a retire of a learned note waits, and so does a note for the full project", () => {
		expect(
			routeNote(
				{ scope: PROJECT, change: { kind: "retires", id: OLD } },
				{ ...auto, target: "learned" },
			),
		).toEqual({ to: "proposed", waits: "retires" });
		expect(routeNote({ scope: PROJECT }, auto)).toEqual({
			to: "proposed",
			waits: "project-scope",
		});
	});
});

describe("isOutsideRead", () => {
	test.each([
		[
			{
				type: "tool-end",
				name: "WebFetch",
				input: { url: "https://a.example" },
			},
		],
		[{ type: "tool-start", name: "WebSearch" }],
		[{ type: "tool-end", name: "webfetch", input: {} }],
		[{ type: "tool-end", name: "codesearch", input: {} }],
		[{ type: "tool-end", name: "web_search", input: { query: "x" } }],
		[{ type: "tool-end", name: "fetch", input: { title: "Fetch a page" } }],
		[{ type: "tool-end", name: "mcp__tracker__get_issue", input: {} }],
		[
			{
				type: "tool-end",
				name: "Bash",
				input: { command: "curl -s example.org" },
			},
		],
		[{ type: "tool-end", name: "execute", input: { command: ["wget", "x"] } }],
		[{ type: "command-start", command: "bun run sync https://a.example/feed" }],
		[{ type: "web-request", method: "GET", url: "https://a.example" }],
	])("%j reads from outside", (event) => {
		expect(isOutsideRead(event)).toBe(true);
	});

	test.each([
		[{ type: "tool-end", name: "Read", input: { file_path: "README.md" } }],
		[{ type: "tool-end", name: "Bash", input: { command: "bun test" } }],
		[
			{
				type: "tool-end",
				name: "search",
				input: { title: "Search the files" },
			},
		],
		[{ type: "tool-end", name: "mcp__tanstack__report_step", input: {} }],
		[{ type: "tool-end", name: "mcp__tanstack__search_knowledge", input: {} }],
		[{ type: "tool-end", name: "read_knowledge", input: { path: "web/a.md" } }],
		[{ type: "command-start", command: "make build" }],
		[{ type: "text", delta: "See https://a.example" }],
		[{ type: "gate-resolved", choice: "ok", note: "curl it" }],
	])("%j does not", (event) => {
		expect(isOutsideRead(event)).toBe(false);
	});
});

describe("readOutsideText", () => {
	test("is true when one event of many is a read from outside", () => {
		const inside = { type: "tool-end", name: "Read", input: {} };
		expect(readOutsideText([inside, inside])).toBe(false);
		expect(readOutsideText([inside, { type: "web-request" }, inside])).toBe(
			true,
		);
		expect(readOutsideText([])).toBe(false);
	});
});
