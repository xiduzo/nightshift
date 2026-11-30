import { describe, expect, test } from "bun:test";
import type { AgentEvent } from "@nightshift/agents/types";
import type { FileLearnedNotes } from "./file-learned-notes";
import { keepReportedLearnings } from "./keep-reported-learnings";

async function* eventsOf(events: AgentEvent[]): AsyncGenerator<AgentEvent> {
	yield* events;
}

async function seenOf(events: AsyncGenerator<AgentEvent>) {
	const seen: AgentEvent[] = [];
	for await (const event of events) seen.push(event);
	return seen;
}

describe("keepReportedLearnings", () => {
	test("keeps the events as they are, and the learnings of each report", async () => {
		const proposed: FileLearnedNotes[] = [];
		const keep = keepReportedLearnings({
			file: async (request) => {
				proposed.push(request);
				return { changes: [] };
			},
			outsideKnowledge: async () => false,
		});
		const events = [
			{ type: "text", text: "Working." },
			{ type: "report", outcome: "pass", learnings: ["Run make first."] },
			{ type: "report", outcome: "pass" },
		] as AgentEvent[];
		const step = { runId: "run-1", stepId: "s1" };
		expect(
			await seenOf(keep({ events: eventsOf(events), projectId: "p1", step })),
		).toEqual(events);
		expect(proposed).toEqual([
			{
				projectId: "p1",
				step,
				notes: [{ text: "Run make first." }],
				by: "agents",
				readOutside: false,
			},
		]);
		const scope = { kind: "flow", flow: "nightly" } as const;
		await seenOf(
			keep({ events: eventsOf(events), projectId: "p1", step, scope }),
		);
		expect(proposed[1]?.notes).toEqual([{ text: "Run make first.", scope }]);
	});

	test("a note that cannot be kept is left out: the step goes on", async () => {
		const keep = keepReportedLearnings({
			file: async () => {
				throw new Error("The disk is full.");
			},
			outsideKnowledge: async () => false,
		});
		const events = [
			{ type: "report", outcome: "pass", learnings: ["One."] },
		] as AgentEvent[];
		expect(
			await seenOf(
				keep({
					events: eventsOf(events),
					projectId: "p1",
					step: { runId: "run-1" },
				}),
			),
		).toEqual(events);
	});

	test("a session that read text from outside before its report says so", async () => {
		const filed: FileLearnedNotes[] = [];
		const keep = keepReportedLearnings({
			file: async (request) => {
				filed.push(request);
				return { changes: [] };
			},
			outsideKnowledge: async () => false,
		});
		const report = { type: "report", outcome: "pass", learnings: ["One."] };
		const events = [
			report,
			{ type: "tool-end", toolCallId: "t1", name: "WebFetch", input: {} },
			report,
		] as AgentEvent[];
		await seenOf(
			keep({
				events: eventsOf(events),
				projectId: "p1",
				step: { runId: "run-1" },
			}),
		);
		expect(filed.map((each) => each.readOutside)).toEqual([false, true]);
	});

	test("a read of a knowledge file is a read from outside in a project with a source from outside, and the changes go to the session", async () => {
		const filed: FileLearnedNotes[] = [];
		const seen = {
			kind: "tidied",
			first: false,
			retired: 0,
			tried: 0,
			waits: 0,
		} as const;
		const keepIn = (outside: boolean) =>
			keepReportedLearnings({
				file: async (request) => {
					filed.push(request);
					return { changes: [seen] };
				},
				outsideKnowledge: async () => outside,
			});
		const events = [
			{ type: "tool-end", toolCallId: "t1", name: "read_knowledge", input: {} },
			{ type: "report", outcome: "pass", learnings: ["One."] },
		] as AgentEvent[];
		const request = {
			projectId: "p1",
			step: { runId: "run-1" },
		};
		const changes: unknown[] = [];
		await seenOf(keepIn(false)({ ...request, events: eventsOf(events) }));
		await seenOf(
			keepIn(true)({
				...request,
				events: eventsOf(events),
				onChange: (change) => changes.push(change),
			}),
		);
		expect(filed.map((each) => each.readOutside)).toEqual([false, true]);
		expect(changes).toEqual([seen]);
	});
});
