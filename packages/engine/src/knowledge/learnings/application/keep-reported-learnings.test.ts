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
			},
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
			},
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
});
