import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { FLOW_VERSION, newFlow } from "@nightshift/flows";
import { commandNode } from "@nightshift/flows/testing";
import type { ComponentProps, ReactNode } from "react";

const requests: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL) => {
	requests.push(
		typeof input === "string"
			? input
			: input instanceof URL
				? input.href
				: input.url,
	);
	return new Promise(() => {});
}) as typeof fetch;

mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));

type DrawingNode = { data: { drawing: ReactNode } };
function ReactFlowProbe({ nodes }: { nodes: DrawingNode[] }) {
	return (
		<div data-probe="react-flow">{nodes.map((node) => node.data.drawing)}</div>
	);
}
const xyflow = { ...(await import("@xyflow/react")) };
mock.module("@xyflow/react", () => ({ ...xyflow, ReactFlow: ReactFlowProbe }));

const toasts: [string, unknown][] = [];
const sonner = { ...(await import("sonner")) };
const record =
	(kind: string) =>
	(message: unknown): string => {
		toasts.push([kind, message]);
		return String(toasts.length);
	};
mock.module("sonner", () => ({
	...sonner,
	toast: Object.assign(record("toast"), {
		info: record("info"),
		error: record("error"),
		success: record("success"),
		warning: record("warning"),
	}),
}));

const navigations: unknown[] = [];
const blocker: {
	status: "idle" | "blocked";
	reset: () => void;
	proceed: () => void;
	options: { shouldBlockFn?: () => boolean } | null;
	calls: string[];
} = {
	status: "idle",
	reset: () => blocker.calls.push("reset"),
	proceed: () => blocker.calls.push("proceed"),
	options: null,
	calls: [],
};
const ROUTER_PROPS = new Set([
	"activeOptions",
	"activeProps",
	"from",
	"hash",
	"ignoreBlocker",
	"inactiveProps",
	"mask",
	"preload",
	"preloadDelay",
	"reloadDocument",
	"replace",
	"resetScroll",
	"search",
	"startTransition",
	"state",
	"viewTransition",
]);
function LinkProbe({
	to,
	params,
	children,
	...rest
}: {
	to?: string;
	params?: Record<string, string>;
	children?: ReactNode | ((state: { isActive: boolean }) => ReactNode);
	[prop: string]: unknown;
}) {
	const attributes = Object.fromEntries(
		Object.entries(rest).filter(([key]) => !ROUTER_PROPS.has(key)),
	);
	return (
		<a
			href={to}
			data-params={params ? JSON.stringify(params) : undefined}
			{...attributes}
		>
			{typeof children === "function"
				? children({ isActive: false })
				: children}
		</a>
	);
}
const router = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
	...router,
	Link: LinkProbe,
	useNavigate: () => (to: unknown) => {
		navigations.push(to);
		return Promise.resolve();
	},
	useBlocker: (options: { shouldBlockFn?: () => boolean }) => {
		blocker.options = options;
		return blocker;
	},
}));

const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { SidebarProvider } = await import("@nightshift/ui/components/sidebar");
const { spaceQueries } = await import("@/features/spaces");
const { FlowEditor } = await import("./flow-editor");

afterAll(() => {
	cleanup();
	mock.module("sonner", () => sonner);
	mock.module("@xyflow/react", () => xyflow);
	globalThis.fetch = realFetch;
});

type EditorProps = ComponentProps<typeof FlowEditor>;

const command = (id: string, x: number, y: number) => ({
	...commandNode(id, { x, y }),
	command: `echo ${id}`,
});

const flow: Flow = {
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start: "a",
	nodes: [
		command("a", 0, 0),
		command("b", 320, 0),
		command("c", 640, 0),
		command("d", 640, 240),
		{
			id: "e",
			type: "call",
			flow: "child",
			inputs: {},
			position: { x: 960, y: 0 },
		},
	],
	edges: [
		{ id: "a-success-b", from: "a", outcome: "success", to: "b" },
		{ id: "a-failure-b", from: "a", outcome: "failure", to: "b" },
		{ id: "b-success-c", from: "b", outcome: "success", to: "c" },
		{ id: "c-success-d", from: "c", outcome: "success", to: "d" },
		{ id: "d-success-e", from: "d", outcome: "success", to: "e" },
	],
};

function readable(html: string): string {
	const seen = new Map<string, string>();
	return html
		.replace(/«[^»]+»|_r_[0-9a-z]+_|:r[0-9a-z]+:/g, (id) => {
			const known = seen.get(id) ?? `id-${seen.size + 1}`;
			seen.set(id, known);
			return known;
		})
		.replace(/(<svg[^>]*class="lucide[^"]*"[^>]*>).*?<\/svg>/g, "$1</svg>")
		.replaceAll("><", ">\n<");
}

const page = () => readable(document.body.innerHTML);

async function settled(): Promise<string> {
	await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
	return page();
}

function mount(
	props: Partial<EditorProps> = {},
	role: "viewer" | "member" = "member",
) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	client.setQueryData(spaceQueries.list().queryKey, {
		active: "s1",
		spaces: [{ id: "s1", name: "Team", personal: false, role }],
	} as never);
	const base: EditorProps = {
		projectId: "p1",
		projectName: "Project",
		name: "demo",
		initialFlow: flow,
		initiallySaved: true,
	};
	const element = () => (
		<QueryClientProvider client={client}>
			<SidebarProvider>
				<FlowEditor {...base} {...props} />
			</SidebarProvider>
		</QueryClientProvider>
	);
	const view = render(element());
	return { ...view, again: () => view.rerender(element()) };
}

function press(key: string, modifiers: Partial<KeyboardEventInit> = {}) {
	act(() => {
		fireEvent.keyDown(document.body, { key, ...modifiers });
	});
}

function station(name: string): HTMLButtonElement {
	const found = document.body.querySelector<HTMLButtonElement>(
		`button[aria-label="${name}"]`,
	);
	if (!found) throw new Error(`no station ${name}`);
	return found;
}

function pick(name: string) {
	act(() => {
		fireEvent.click(station(name));
	});
}

function openSettings() {
	act(() => {
		fireEvent.click(
			document.querySelector('[aria-label="More actions for demo"]') as Element,
		);
	});
	const item = [
		...document.querySelectorAll<HTMLElement>("[role='menuitem']"),
	].find((one) => one.textContent === "Flow settings");
	if (!item) throw new Error("no Flow settings item");
	act(() => {
		fireEvent.click(item);
	});
}

function description(): HTMLTextAreaElement {
	const field = document.body.querySelector<HTMLTextAreaElement>(
		"textarea[placeholder='What this flow does, in one line.']",
	);
	if (!field) throw new Error("no description field");
	return field;
}

function describeFlow(text: string) {
	openSettings();
	act(() => {
		fireEvent.change(description(), { target: { value: text } });
	});
}

beforeEach(() => {
	cleanup();
	requests.length = 0;
	toasts.length = 0;
	navigations.length = 0;
	blocker.status = "idle";
	blocker.calls = [];
	blocker.options = null;
	window.localStorage.clear();
	window.sessionStorage.clear();
});

describe("the flow editor: what it shows", () => {
	test("a saved flow", async () => {
		mount();
		expect(await settled()).toMatchSnapshot();
	});

	test("a new blank flow opens the chat", async () => {
		mount({ initialFlow: newFlow(), initiallySaved: false });
		expect(await settled()).toMatchSnapshot();
	});

	test("a node selected", async () => {
		mount();
		pick("b");
		expect(station("b").getAttribute("aria-pressed")).toBe("true");
		expect(await settled()).toMatchSnapshot();
	});

	test("the flow settings, from the menu", async () => {
		mount();
		openSettings();
		expect(description().value).toBe("");
		expect(await settled()).toMatchSnapshot();
	});

	test("an edit not saved yet", async () => {
		mount();
		describeFlow("Checks the night");
		expect(await settled()).toMatchSnapshot();
	});

	test("the revision link opens the revisions once", async () => {
		const used: string[] = [];
		const view = mount({
			revisionLink: "rev-1",
			onRevisionLinkUsed: () => used.push("revision"),
		});
		act(() => view.again());
		expect(used).toEqual(["revision"]);
		expect(await settled()).toMatchSnapshot();
	});

	test("the chat link opens the chat and is dropped after the first render", async () => {
		const used: string[] = [];
		mount({
			chatLink: { kind: "open" },
			onChatLinkUsed: () => used.push("chat"),
		});
		expect(used).toEqual([]);
		await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
		expect(used).toEqual(["chat"]);
		expect(await settled()).toMatchSnapshot();
	});
});

describe("the flow editor: keys", () => {
	test("Cmd+Z and Cmd+Shift+Z walk the history", async () => {
		mount();
		describeFlow("Checks the night");
		press("z", { metaKey: true });
		expect(description().value).toBe("");
		press("z", { metaKey: true, shiftKey: true });
		expect(description().value).toBe("Checks the night");
	});

	test("Cmd+S saves a changed flow, and not an unchanged one", async () => {
		mount();
		const saves = () => requests.filter((url) => url.includes("save"));
		press("s", { metaKey: true });
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
		expect(saves()).toEqual([]);
		describeFlow("Checks the night");
		press("s", { metaKey: true });
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
		expect(saves().length).toBe(1);
		expect(page()).toContain("Saving");
	});

	test.each(["viewer", "member"] as const)(
		"Save and Cmd+S, as a %s of the Space: off for a viewer only",
		async (role) => {
			mount({}, role);
			await settled();
			describeFlow("Checks the night");
			const save = [
				...document.body.querySelectorAll<HTMLButtonElement>("button"),
			].find((one) => one.textContent === "Save");
			expect(save?.disabled).toBe(role === "viewer");
			press("s", { metaKey: true });
			await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
			const saves = requests.filter((url) => url.includes("save"));
			expect(saves.length).toBe(role === "viewer" ? 0 : 1);
		},
	);

	test.each(["viewer", "member"] as const)(
		"Copy into project, as a %s of the Space: off for a viewer only",
		async (role) => {
			mount({}, role);
			const more = document.querySelector(
				'[aria-label="More actions for demo"]',
			);
			fireEvent.click(more as Element);
			await settled();
			const items = [
				...document.querySelectorAll<HTMLElement>("[role='menuitem']"),
			];
			const off = (name: string) =>
				items
					.find((one) => one.textContent === name)
					?.getAttribute("aria-disabled") === "true";
			expect(items.map((one) => one.textContent)).toContain(
				"Copy into project…",
			);
			expect(off("Copy into project…")).toBe(role === "viewer");
			expect(off("Export as file")).toBe(false);
		},
	);

	test("Escape closes the flow settings, but not from a field", async () => {
		mount();
		openSettings();
		const before = await settled();
		act(() => {
			fireEvent.keyDown(description(), { key: "Escape" });
		});
		expect(await settled()).toBe(before);
		press("Escape");
		expect(
			document.body.querySelector(
				"textarea[placeholder='What this flow does, in one line.']",
			),
		).toBeNull();
	});
});

describe("the flow editor: effects", () => {
	test("leaving with changes asks first", async () => {
		const view = mount();
		expect(blocker.options?.shouldBlockFn?.()).toBe(false);
		describeFlow("Checks the night");
		expect(blocker.options?.shouldBlockFn?.()).toBe(true);
		blocker.status = "blocked";
		act(() => view.again());
		expect(await settled()).toMatchSnapshot();
	});
});
