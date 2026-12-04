import { describe, expect, test } from "bun:test";

import type { TranscriptEntry } from "@nightshift/client";
import { applyEntries } from "./transcript";
import type {
	GateResolvedItem,
	ToolItem,
	TranscriptItem,
} from "./transcript-items";
import { changedRows } from "./transcript-rows";
import { emptyRunTranscript } from "./transcript-state";

type StepEvent = TranscriptEntry["event"];

function entriesOf(events: StepEvent[], from = 0): TranscriptEntry[] {
	return events.map((event, at) => ({
		seq: from + at,
		stepId: "step",
		sessionId: "s1",
		at: from + at,
		event,
	}));
}

function itemsOf(entries: TranscriptEntry[][]): TranscriptItem[] {
	const state = entries.reduce(applyEntries, emptyRunTranscript);
	return state.steps.get("step")?.items ?? [];
}

function toolItem(events: StepEvent[]): ToolItem | undefined {
	return itemsOf([entriesOf(events)]).find(
		(item): item is ToolItem => item.kind === "tool",
	);
}

describe("an agent's tool call", () => {
	const call: StepEvent[] = [
		{ type: "tool-start", toolCallId: "c1", name: "Bash" },
		{
			type: "tool-end",
			toolCallId: "c1",
			name: "Bash",
			input: { command: "ls" },
		},
	];

	test("fails when the harness marks its result as an error", () => {
		const item = toolItem([
			...call,
			{
				type: "tool-result",
				toolCallId: "c1",
				content: "No such file",
				isError: true,
			},
		]);
		expect(item).toMatchObject({ result: "No such file", failed: true });
	});

	test("without the mark is done, as in older transcripts", () => {
		const item = toolItem([
			...call,
			{ type: "tool-result", toolCallId: "c1", content: "a.txt" },
		]);
		expect(item?.result).toBe("a.txt");
		expect(item?.failed).toBeUndefined();
	});
});

describe("an answered Gate", () => {
	const opened: StepEvent = {
		type: "gate-open",
		question: "Ready?",
		choices: [{ name: "ready", color: "green" }, { name: "revise" }],
	};
	const answered = (choice: string) =>
		itemsOf([
			entriesOf([opened]),
			entriesOf([{ type: "gate-resolved", choice, note: "" }], 1),
		]).find((item): item is GateResolvedItem => item.kind === "gate-resolved");

	test("shows the colour the Gate gave the choice, from an earlier batch", () => {
		expect(answered("ready")?.color).toBe("green");
	});

	test("without a colour on the choice has none", () => {
		expect(answered("revise")?.color).toBeUndefined();
	});
});

describe("the agent's thinking", () => {
	test("joins its deltas into one thought, from the entry before it to its last delta", () => {
		const items = itemsOf([
			entriesOf([
				{ type: "session", sessionId: "h1" },
				{ type: "thinking", messageId: "r1", delta: "Read " },
				{ type: "thinking", messageId: "r1", delta: "the tests." },
			]),
		]);
		expect(items.find((item) => item.kind === "thinking")).toMatchObject({
			key: "thinking:s1:r1",
			text: "Read the tests.",
			startedAt: 0,
			endedAt: 2,
			done: false,
		});
	});

	test("is over once anything follows it, also in a later batch", () => {
		const state = [
			entriesOf([{ type: "thinking", messageId: "r1", delta: "Hmm." }]),
			entriesOf([{ type: "text", messageId: "m1", delta: "Done." }], 1),
		].reduce(applyEntries, emptyRunTranscript);
		const thought = state.steps
			.get("step")
			?.items.find((item) => item.kind === "thinking");
		expect(thought).toMatchObject({ done: true });
	});
});

describe("a subagent's work", () => {
	const task = {
		subagent_type: "Explore",
		description: "Find the tests",
		prompt: "Find them.",
	};
	const start: StepEvent[] = [
		{ type: "tool-start", toolCallId: "task", name: "Agent" },
		{ type: "tool-end", toolCallId: "task", name: "Agent", input: task },
	];
	const sub = { parentToolCallId: "task" };

	test("goes inside the call that started it, not into the transcript", () => {
		const items = itemsOf([
			entriesOf([
				...start,
				{ type: "thinking", messageId: "r", delta: "Where?", ...sub },
				{ type: "tool-start", toolCallId: "g", name: "Grep", ...sub },
				{
					type: "tool-end",
					toolCallId: "g",
					name: "Grep",
					input: { pattern: "test" },
					...sub,
				},
				{ type: "tool-result", toolCallId: "g", content: "a.test.ts", ...sub },
				{ type: "text", messageId: "m", delta: "In a.test.ts.", ...sub },
				{ type: "tool-result", toolCallId: "task", content: "In a.test.ts." },
			]),
		]);
		expect(items.map((item) => item.kind)).toEqual(["session", "tool"]);
		const call = items[1] as ToolItem;
		expect(call).toMatchObject({ result: "In a.test.ts.", endedAt: 7 });
		expect(call.steps?.map((step) => step.kind)).toEqual([
			"thinking",
			"tool",
			"message",
		]);
		expect(call.steps?.[0]).toMatchObject({ text: "Where?", done: true });
		expect(call.steps?.[1]).toMatchObject({
			name: "Grep",
			input: { pattern: "test" },
			result: "a.test.ts",
		});
		expect(call.lastAt).toBe(6);
	});

	test("without the call it started from, shows in the transcript", () => {
		const items = itemsOf([
			entriesOf([{ type: "text", messageId: "m", delta: "Hi.", ...sub }]),
		]);
		expect(items.map((item) => item.kind)).toEqual(["session", "message"]);
	});
});

describe("what a step changed in the run's copy of the project", () => {
	const changes = (to: string): StepEvent => ({
		type: "worktree-changes",
		from: "t0",
		to,
		files: [{ path: "a.ts", status: "added", added: 1, removed: 0 }],
	});

	test("makes no item, and the step keeps the last list", () => {
		const state = [
			entriesOf([{ type: "worktree-snapshot", tree: "t0" }, changes("t1")]),
			entriesOf([{ type: "command-start", command: "make" }, changes("t2")], 2),
		].reduce(applyEntries, emptyRunTranscript);
		const step = state.steps.get("step");
		expect(step?.items.map((item) => item.kind)).toEqual([
			"session",
			"command",
		]);
		expect(step?.changes).toMatchObject({ to: "t2" });
	});
});

describe("a live batch", () => {
	const start: StepEvent[] = [
		{ type: "text", messageId: "m1", delta: "Looking." },
		{ type: "tool-start", toolCallId: "c1", name: "Bash" },
		{ type: "tool-start", toolCallId: "c2", name: "Read" },
		{ type: "tool-start", toolCallId: "c3", name: "Edit" },
		{
			type: "tool-end",
			toolCallId: "c3",
			name: "Edit",
			input: { file_path: "a.ts", old_string: "a", new_string: "b" },
		},
		{ type: "thinking", messageId: "t1", delta: "Next" },
	];

	function stepOf(batches: StepEvent[][]) {
		let from = 0;
		let state = emptyRunTranscript;
		const kept = [];
		for (const events of batches) {
			state = applyEntries(state, entriesOf(events, from));
			from += events.length;
			const step = state.steps.get("step");
			if (step) kept.push(step);
		}
		return kept;
	}

	test("keeps the rows and calls it did not change", () => {
		const [before, after] = stepOf([
			start,
			[{ type: "thinking", messageId: "t1", delta: " step" }],
		]);
		expect(after?.rows[0]).toBe(before?.rows[0] as never);
		expect(after?.calls).toBe(before?.calls as never);
		expect(after?.rows.at(-1)).not.toBe(before?.rows.at(-1) as never);
	});

	test("changes only the row of the call that got its result", () => {
		const [before, after] = stepOf([
			start,
			[{ type: "tool-result", toolCallId: "c2", content: "text" }],
		]);
		expect(after?.rows[1]).toBe(before?.rows[1] as never);
		expect(after?.rows[2]).not.toBe(before?.rows[2] as never);
		expect(after?.calls.calls).not.toBe(before?.calls.calls as never);
		expect(after?.calls.edits).toBe(before?.calls.edits as never);
		expect(after?.calls.edits.map((call) => call.toolCallId)).toEqual(["c3"]);
	});

	test("gives the same rows as a fold of the whole transcript", () => {
		let seed = 7;
		const next = (n: number) => {
			seed = (seed * 1664525 + 1013904223) >>> 0;
			return seed % n;
		};
		const events: StepEvent[] = [];
		const open: string[] = [];
		for (let at = 0; events.length < 1500; at++) {
			const pick = next(10);
			const call = `c${at}`;
			if (pick < 3) {
				events.push({
					type: "thinking",
					messageId: `t${Math.floor(at / 4)}`,
					delta: "x",
				});
			} else if (pick < 4) {
				events.push({
					type: "text",
					messageId: `m${Math.floor(at / 4)}`,
					delta: "y",
				});
			} else if (pick < 6) {
				const name = next(5) === 0 ? "Task" : "Bash";
				events.push({ type: "tool-start", toolCallId: call, name });
				if (next(2) === 0) {
					events.push({
						type: "tool-end",
						toolCallId: call,
						name,
						input:
							name === "Task"
								? { prompt: "p", description: "d" }
								: { command: "ls" },
					});
				}
				open.push(call);
			} else if (pick < 8 && open.length > 0) {
				const done = open.splice(next(open.length), 1)[0] as string;
				if (next(3) === 0) {
					events.push({
						type: "tool-start",
						toolCallId: `${done}-in`,
						name: "Read",
						parentToolCallId: done,
					} as StepEvent);
				} else {
					events.push({ type: "tool-result", toolCallId: done, content: "ok" });
				}
			} else if (pick < 9) {
				events.push({ type: "command-start", command: "make" });
				for (let line = next(3); line > 0; line--) {
					events.push({
						type: "command-output",
						stream: "stdout",
						text: "out\n",
					});
				}
				if (next(2) === 0) events.push({ type: "command-exit", exitCode: 0 });
			} else {
				events.push({ type: "report", outcome: "pass", summary: "s" });
			}
		}
		let state = emptyRunTranscript;
		for (let start = 0; start < events.length; ) {
			const size = 1 + next(4);
			state = applyEntries(
				state,
				entriesOf(events.slice(start, start + size), start),
			);
			start += size;
			const step = state.steps.get("step");
			if (!step) continue;
			expect(step.rows).toEqual(changedRows(step.items, step.index, [], 0));
		}
	});
});
