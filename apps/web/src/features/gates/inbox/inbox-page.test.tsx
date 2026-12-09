import { afterAll, expect, mock, test } from "bun:test";

const realFetch = globalThis.fetch;
const asked: string[] = [];
globalThis.fetch = (async (input: Request | string | URL) => {
	const url = input instanceof Request ? input.url : String(input);
	for (const [, path] of url.matchAll(/\/rpc\/([a-zA-Z/]+)/g)) {
		if (path !== "__batch__") asked.push(path.replaceAll("/", "."));
	}
	return new Promise<Response>(() => {});
}) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const { render, fireEvent, waitFor } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } =
	await import("@tanstack/react-router");
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { SidebarProvider } = await import("@nightshift/ui/components/sidebar");
const { gateQueries } = await import("../queries");
const { InboxPage } = await import("./inbox-page");

afterAll(() => {
	globalThis.fetch = realFetch;
});

const gate = (n: number) => ({
	spaceId: "s1",
	spaceName: "Home",
	canAnswer: true,
	runId: `r${n}`,
	runTitle: `Run ${n}`,
	flowName: "night",
	projectId: "p1",
	projectName: "site",
	stepId: `step-${n}`,
	nodeId: "ship",
	question: `Question number ${n}?`,
	choices: [{ name: "approve" }, { name: "reject" }],
	urgency: "today" as const,
	brief: {
		urgencyBy: "default" as const,
		situation: null,
		background: [],
		recommendation: null,
		byModel: [],
	},
	lockScreen: false,
	openedAt: 1_700_000_000_000 + n,
	deadline: null,
	form: null,
	walker: { id: "d1", name: null, thisDevice: true },
	answerPending: false,
	answerDropped: null,
	branchesWork: false,
});

test("the next Gate shows as the answer goes, before the Host replies", async () => {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	queryClient.setQueryData(gateQueries.open().queryKey, [gate(1), gate(2)]);
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<TooltipProvider>
					<SidebarProvider>
						<InboxPage place={{ view: "todo" }} onPlace={() => {}} />
					</SidebarProvider>
				</TooltipProvider>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	const view = render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	await waitFor(() => view.getByText("Question number 1?"));
	const approve = [
		...view.container.querySelectorAll("button[aria-pressed]"),
	].find((button) => /approve/i.test(button.textContent ?? ""));
	if (!approve) throw new Error("no Approve choice");
	fireEvent.click(approve);
	const send = await waitFor(() => {
		const found = view
			.getAllByRole("button")
			.find((button) => button.textContent?.startsWith("Send"));
		if (!found) throw new Error("no Send button");
		return found;
	});
	fireEvent.click(send);

	await waitFor(() => view.getByText("Question number 2?"));
	expect(view.queryByText("Question number 1?")).toBeNull();
	expect(asked).toContain("gates.resolve");
});
