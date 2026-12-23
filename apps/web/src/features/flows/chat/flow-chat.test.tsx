import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ChatEvent, Flow } from "@nightshift/flows";
import { FLOW_VERSION } from "@nightshift/flows";
import { commandNode } from "@nightshift/flows/testing";

mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;

const stream: { emit: (event: ChatEvent) => void } = { emit: () => {} };
const realFollow = { ...(await import("./follow-chat")) };
mock.module("./follow-chat", () => ({
	...realFollow,
	followChat: ({ onEvent }: { onEvent: (event: ChatEvent) => void }) =>
		new Promise(() => {
			stream.emit = onEvent;
		}),
}));

const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { threadKey } = await import("./chat-thread");
const { FlowChat } = await import("./flow-chat");
const { useChatPanel } = await import("./use-chat-panel");

afterAll(() => {
	cleanup();
	mock.module("./follow-chat", () => realFollow);
	globalThis.fetch = realFetch;
});

const flow: Flow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "a",
	nodes: [{ ...commandNode("a", { x: 0, y: 0 }), command: "echo a" }],
	edges: [],
};

const proposed: Flow = {
	...flow,
	nodes: [
		...flow.nodes,
		{ ...commandNode("b", { x: 320, y: 0 }), command: "echo b" },
	],
};

function seedProposal() {
	sessionStorage.setItem(
		threadKey("p1", "demo"),
		JSON.stringify({
			messages: [
				{ id: "m1:person", role: "person", text: "Add a step" },
				{
					id: "m1:agent",
					role: "agent",
					text: "Here is a change.",
					proposal: {
						proposal: { flow: proposed, summary: "Adds b", issues: [] },
						baseJson: JSON.stringify(flow),
						status: "open",
					},
				},
			],
		}),
	);
}

function mount() {
	const editor: {
		renders: number;
		panel: ReturnType<typeof useChatPanel> | null;
	} = { renders: 0, panel: null };
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	function Editor() {
		editor.renders += 1;
		const chat = useChatPanel(flow, { openAtStart: false });
		editor.panel = chat;
		return (
			<FlowChat
				assistant={{
					projectId: "p1",
					flowName: "demo",
					flow,
					readFlow: () => flow,
					changeFlow: () => {},
				}}
				savable
				control={chat.control}
			/>
		);
	}
	render(
		<QueryClientProvider client={client}>
			<Editor />
		</QueryClientProvider>,
	);
	act(() => editor.panel?.toggle());
	return editor;
}

const button = (text: string) => {
	const found = [...document.querySelectorAll("button")].find((candidate) =>
		candidate.textContent?.includes(text),
	);
	if (!found) throw new Error(`no button ${text}`);
	return found;
};

describe("the flow chat in the editor", () => {
	beforeEach(() => {
		cleanup();
		sessionStorage.clear();
	});

	test("a proposal shown on the canvas reaches the editor, and hiding it clears it", () => {
		seedProposal();
		const editor = mount();
		expect(editor.panel?.preview).toBeNull();

		act(() => fireEvent.click(button("Show on canvas")));
		expect(editor.panel?.preview?.proposed).toEqual(proposed);

		act(() => fireEvent.click(button("Show my flow")));
		expect(editor.panel?.preview).toBeNull();
	});

	test("closing the chat hides the proposal", () => {
		seedProposal();
		const editor = mount();
		act(() => fireEvent.click(button("Show on canvas")));
		act(() => editor.panel?.toggle());
		expect(editor.panel?.preview).toBeNull();
	});

	test("an answer that streams in renders the chat, not the editor", () => {
		const editor = mount();
		const box = document.querySelector("textarea");
		if (!box) throw new Error("no composer");
		act(() => fireEvent.change(box, { target: { value: "Add a step" } }));
		const send = document.querySelector("button[aria-label='Send']");
		if (!send) throw new Error("no send button");
		act(() => fireEvent.click(send));
		const before = editor.renders;
		for (const word of ["One ", "two ", "three."]) {
			act(() => stream.emit({ type: "text", delta: word }));
		}
		expect(document.body.textContent).toContain("One two three.");
		expect(editor.renders).toBe(before);
	});

	test("the answer that streams shows what the agent does, and the earlier answer keeps its text", () => {
		seedProposal();
		mount();
		const box = document.querySelector("textarea");
		if (!box) throw new Error("no composer");
		act(() => fireEvent.change(box, { target: { value: "And a test" } }));
		const send = document.querySelector("button[aria-label='Send']");
		if (!send) throw new Error("no send button");
		act(() => fireEvent.click(send));
		expect(document.body.textContent).toContain("The agent is working…");

		act(() => stream.emit({ type: "activity", text: "Reads the flow" }));
		act(() => stream.emit({ type: "text", delta: "A test " }));
		act(() => stream.emit({ type: "text", delta: "step." }));

		expect(document.body.textContent).toContain("Reads the flow");
		expect(document.body.textContent).toContain("A test step.");
		expect(document.body.textContent).toContain("Here is a change.");
		expect(document.body.textContent).toContain("And a test");
	});

	test("an applied change gives its message a restore point, and the restore opens the change again", () => {
		seedProposal();
		mount();
		expect(document.body.textContent).not.toContain("Restore the flow to here");

		act(() => fireEvent.click(button("Apply")));
		expect(document.body.textContent).toContain("Applied");

		act(() => fireEvent.click(button("Restore the flow to here")));
		expect(document.body.textContent).not.toContain("Restore the flow to here");
		expect(button("Apply")).toBeTruthy();
	});
});
