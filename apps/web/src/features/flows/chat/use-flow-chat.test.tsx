import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ChatEvent, Flow } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { commandNode } from "@nightshift/flows/testing";

mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));

const stream: {
	emit: (event: ChatEvent) => void;
	finish: () => void;
} = { emit: () => {}, finish: () => {} };
const realFollow = { ...(await import("./follow-chat")) };
mock.module("./follow-chat", () => ({
	...realFollow,
	followChat: ({ onEvent }: { onEvent: (event: ChatEvent) => void }) =>
		new Promise((resolve) => {
			stream.emit = onEvent;
			stream.finish = () => resolve({ kind: "done" });
		}),
}));

const { act, cleanup, render } = await import("@testing-library/react");
const { threadKey } = await import("./chat-thread");
const { useFlowChat } = await import("./use-flow-chat");

afterAll(() => {
	cleanup();
	mock.module("./follow-chat", () => realFollow);
});

const flow: Flow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "a",
	nodes: [{ ...commandNode("a", { x: 0, y: 0 }), command: "echo a" }],
	edges: [],
};

const key = threadKey("p1", "demo");

function mount() {
	const chat: { current: ReturnType<typeof useFlowChat> | null } = {
		current: null,
	};
	function Harness() {
		chat.current = useFlowChat("p1", "demo");
		return null;
	}
	const view = render(<Harness />);
	return { chat, view };
}

function stored(): { role: string; text: string }[] {
	return JSON.parse(sessionStorage.getItem(key) ?? '{"messages":[]}').messages;
}

describe("useFlowChat keeps the thread for this tab", () => {
	beforeEach(() => {
		cleanup();
		sessionStorage.clear();
	});

	test("the whole answer is kept once it ends", async () => {
		const { chat } = mount();
		act(() => chat.current?.send("Add a step", flow));
		for (const word of ["One ", "two ", "three."]) {
			act(() => stream.emit({ type: "text", delta: word }));
		}
		await act(async () => stream.finish());
		expect(chat.current?.streaming).toBe(false);
		expect(stored().map((message) => message.text)).toEqual([
			"Add a step",
			"One two three.",
		]);
	});

	test("an answer that is still coming is kept as far as it got when the editor closes", () => {
		const { chat, view } = mount();
		act(() => chat.current?.send("Add a step", flow));
		act(() => stream.emit({ type: "text", delta: "One " }));
		act(() => stream.emit({ type: "text", delta: "two" }));
		view.unmount();
		expect(stored().map((message) => message.text)).toEqual([
			"Add a step",
			"One two",
		]);
	});
});
