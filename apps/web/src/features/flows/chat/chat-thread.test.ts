import { describe, expect, test } from "bun:test";
import { FLOW_VERSION, type FlowProposal, flowSchema } from "@nightshift/flows";
import {
	appliedFrom,
	applyChatEvent,
	type ChatThread,
	chatAgent,
	chatRequest,
	EMPTY_THREAD,
	endAnswer,
	readThread,
	restorePoint,
	setProposalStatus,
	startAnswer,
	startedBy,
	threadKey,
	threadOpening,
	writeThread,
} from "./chat-thread";

const proposal: FlowProposal = {
	flow: flowSchema.parse({
		version: FLOW_VERSION,
		start: "build",
		nodes: [],
		edges: [],
	}),
	summary: "Adds a test step.",
	issues: [],
};

const asked = startAnswer(EMPTY_THREAD, "Run the tests", {
	person: "1:person",
	agent: "1:agent",
});

function memoryStore() {
	const items = new Map<string, string>();
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key),
	};
}

describe("a chat answer", () => {
	test("text deltas, the thread, a proposal and usage fill the last answer", () => {
		let thread = applyChatEvent(
			asked,
			{ type: "thread", threadId: "t1" },
			"{}",
		);
		thread = applyChatEvent(thread, { type: "text", delta: "I add " }, "{}");
		thread = applyChatEvent(thread, { type: "text", delta: "a step." }, "{}");
		thread = applyChatEvent(thread, { type: "activity", text: "Reads" }, "{}");
		thread = applyChatEvent(thread, { type: "proposal", proposal }, "BASE");
		thread = applyChatEvent(
			thread,
			{
				type: "usage",
				usage: { inputTokens: 1, outputTokens: 2, costUsd: 0.01 },
			},
			"{}",
		);
		expect(thread.threadId).toBe("t1");
		expect(thread.messages).toEqual([
			{ id: "1:person", role: "person", text: "Run the tests" },
			{
				id: "1:agent",
				role: "agent",
				text: "I add a step.",
				proposal: { proposal, baseJson: "BASE", status: "open" },
				usage: { inputTokens: 1, outputTokens: 2, costUsd: 0.01 },
			},
		]);
		const applied = setProposalStatus(thread, "1:agent", "applied");
		expect(applied.messages.at(-1)).toMatchObject({
			id: "1:agent",
			proposal: { status: "applied" },
		});
	});

	test("an error event, a broken stream and a stop end the answer", () => {
		const failed = applyChatEvent(
			asked,
			{ type: "error", message: "Add a profile first." },
			"{}",
		);
		expect(failed.messages.at(-1)).toMatchObject({
			error: "Add a profile first.",
		});
		expect(
			endAnswer(failed, { error: "Lost the connection." }).messages.at(-1),
		).toMatchObject({ error: "Add a profile first." });
		expect(endAnswer(asked, { stopped: true }).messages.at(-1)).toMatchObject({
			stopped: true,
		});
	});
});

describe("the kept chat", () => {
	test("reads back what it wrote, per project and flow", () => {
		const store = memoryStore();
		const key = threadKey("p1", "build");
		writeThread(store, key, asked);
		expect(readThread(store, key)).toEqual(asked);
		expect(readThread(store, threadKey("p1", "other"))).toEqual(EMPTY_THREAD);
		writeThread(store, key, EMPTY_THREAD);
		expect(store.items.size).toBe(0);
	});

	test("anything it cannot read is an empty chat", () => {
		const store = memoryStore();
		store.setItem("bad", "{not json");
		store.setItem("wrong", JSON.stringify({ messages: [{ role: "x" }] }));
		expect(readThread(store, "bad")).toEqual(EMPTY_THREAD);
		expect(readThread(store, "wrong")).toEqual(EMPTY_THREAD);
		expect(readThread(undefined, "any")).toEqual(EMPTY_THREAD);
		const throwing = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("full");
			},
			removeItem: () => {},
		};
		expect(readThread(throwing, "any")).toEqual(EMPTY_THREAD);
		expect(() => writeThread(throwing, "any", asked)).not.toThrow();
	});
});

describe("a chat about a run", () => {
	const flow = proposal.flow;
	const input = { projectId: "p1", flowName: "build", flow, message: "Why?" };
	const aboutRun = (runId: string) => startedBy("run.improve", { runId });

	test("every message carries the run and the entry, and the thread once it has one", () => {
		const about = aboutRun("run-1");
		expect(chatRequest(about, input)).toEqual({
			...input,
			entry: "run.improve",
			runId: "run-1",
		});
		const continued = applyChatEvent(
			startAnswer(about, "Why?", { person: "1:person", agent: "1:agent" }),
			{ type: "thread", threadId: "t1" },
			"{}",
		);
		expect(continued.runId).toBe("run-1");
		expect(chatRequest(continued, input)).toEqual({
			...input,
			entry: "run.improve",
			threadId: "t1",
			runId: "run-1",
		});
	});

	test("a chat about the flow sends no run, and is the editor's own", () => {
		expect(chatRequest(EMPTY_THREAD, input)).toEqual({
			...input,
			entry: "flow.build",
		});
	});

	test("a chat kept from before entries, about a run, improves", () => {
		const kept: ChatThread = { runId: "run-1", messages: [] };
		expect(chatRequest(kept, input).entry).toBe("run.improve");
		expect(chatAgent(kept)).toBe("improver");
	});

	test("is kept over a reload, before its first message too", () => {
		const store = memoryStore();
		const key = threadKey("p1", "build");
		writeThread(store, key, aboutRun("run-1"));
		expect(readThread(store, key)).toEqual(aboutRun("run-1"));
		store.setItem(key, JSON.stringify({ runId: 7, messages: [] }));
		expect(readThread(store, key)).toEqual(EMPTY_THREAD);
		store.setItem(key, JSON.stringify({ entry: "other", messages: [] }));
		expect(readThread(store, key)).toEqual(EMPTY_THREAD);
		store.setItem(
			key,
			JSON.stringify({
				entry: "spend.saving",
				saving: { kind: "x" },
				messages: [],
			}),
		);
		expect(readThread(store, key)).toEqual(EMPTY_THREAD);
		const improve = startedBy("flow.improve");
		writeThread(store, key, improve);
		expect(readThread(store, key)).toEqual(improve);
	});
});

describe("the first message of an entry", () => {
	const flow = proposal.flow;
	const where = { projectId: "p1", flowName: "build", flow };

	test("sends the entry and no text: the page shows the same words", () => {
		const thread = startedBy("run.improve", { runId: "run-1" });
		const request = chatRequest(thread, where);
		expect(request).toEqual({ ...where, entry: "run.improve", runId: "run-1" });
		expect("message" in request).toBe(false);
		expect(threadOpening(thread)).toContain("Why did this run not finish?");
	});

	test("a way to save goes with the first message only", () => {
		const saving = { kind: "costly", step: "write / build:2" } as const;
		const thread = startedBy("spend.saving", { runId: "run-1", saving });
		expect(chatRequest(thread, where)).toEqual({
			...where,
			entry: "spend.saving",
			saving,
			runId: "run-1",
		});
		expect(threadOpening(thread)).toContain("the step write / build:2");
		expect(chatRequest(thread, { ...where, message: "And now?" })).toEqual({
			...where,
			message: "And now?",
			entry: "spend.saving",
			runId: "run-1",
		});
	});

	test("the editor's chat and a chat to improve the flow have none", () => {
		expect(threadOpening(EMPTY_THREAD)).toBeNull();
		expect(threadOpening(startedBy("flow.improve"))).toBeNull();
	});
});

describe("the agent of a chat", () => {
	test("the editor's own chat is the Builder's", () => {
		expect(chatAgent(EMPTY_THREAD)).toBe("builder");
		expect(chatAgent(startedBy("flow.build"))).toBe("builder");
	});

	test("an improve entry or a run makes it the Improver's, and it stays", () => {
		expect(chatAgent(startedBy("flow.improve"))).toBe("improver");
		expect(chatAgent(startedBy("spend.saving", { runId: "r" }))).toBe(
			"improver",
		);
		const continued = applyChatEvent(
			startAnswer(startedBy("run.improve", { runId: "r" }), "Then what?", {
				person: "1:person",
				agent: "1:agent",
			}),
			{ type: "thread", threadId: "t1" },
			"{}",
		);
		expect(chatAgent(continued)).toBe("improver");
		expect(
			chatAgent({ ...EMPTY_THREAD, runId: "r", entry: "flow.build" }),
		).toBe("improver");
	});
});

describe("Undo after Apply", () => {
	test("opens the proposal again", () => {
		const shown = applyChatEvent(asked, { type: "proposal", proposal }, "B");
		const applied = setProposalStatus(shown, "1:agent", "applied");
		const undone = setProposalStatus(applied, "1:agent", "open");
		expect(undone).toEqual(shown);
	});
});

describe("a restore point", () => {
	function threeProposals(): ChatThread {
		let thread: ChatThread = EMPTY_THREAD;
		for (const [n, base] of ["A", "B", "C"].entries()) {
			thread = startAnswer(thread, `Change ${n}`, {
				person: `${n}:person`,
				agent: `${n}:agent`,
			});
			thread = applyChatEvent(thread, { type: "proposal", proposal }, base);
		}
		return thread;
	}

	test("only an applied proposal has one", () => {
		const thread = threeProposals();
		expect(restorePoint(thread, "0:agent")).toBeUndefined();
		expect(restorePoint(thread, "0:person")).toBeUndefined();
		expect(restorePoint(thread, "nope")).toBeUndefined();
	});

	test("goes back to the draft sent with the message", () => {
		const thread = setProposalStatus(threeProposals(), "1:agent", "applied");
		expect(restorePoint(thread, "1:agent")).toEqual({
			baseJson: "B",
			applied: ["1:agent"],
		});
	});

	test("takes out each applied proposal after it, not the ones before", () => {
		let thread = threeProposals();
		for (const id of ["0:agent", "1:agent", "2:agent"])
			thread = setProposalStatus(thread, id, "applied");
		thread = setProposalStatus(thread, "2:agent", "discarded");
		expect(restorePoint(thread, "1:agent")?.applied).toEqual(["1:agent"]);
		thread = setProposalStatus(thread, "2:agent", "applied");
		expect(restorePoint(thread, "0:agent")).toEqual({
			baseJson: "A",
			applied: ["0:agent", "1:agent", "2:agent"],
		});
	});

	test("the count of changes from a message on is the count that its restore takes out", () => {
		const statuses = ["open", "applied", "discarded"] as const;
		for (const first of statuses)
			for (const second of statuses)
				for (const third of statuses) {
					let thread = threeProposals();
					for (const [n, status] of [first, second, third].entries())
						thread = setProposalStatus(thread, `${n}:agent`, status);
					const counts = appliedFrom(thread);
					for (const message of thread.messages)
						expect(counts.get(message.id)).toBe(
							restorePoint(thread, message.id)?.applied.length,
						);
				}
	});
});
