import { afterAll, afterEach, expect, mock, test } from "bun:test";

import type { RunSummary } from "@nightshift/client";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const { cleanup, render, screen } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } =
	await import("@tanstack/react-router");
const { SidebarProvider } = await import("@nightshift/ui/components/sidebar");
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { runQueries } = await import("../queries");
const { RunPage } = await import("./run-page");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
});

const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const walker = { id: "d1", name: "Studio", thisDevice: true };
const row = {
	id: "run-1",
	projectId: "p1",
	walker,
	device: walker,
	trigger: { kind: "manual" },
	startedBy: null,
	flowName: "nightly-report",
	title: "Nightly report",
	worktreePath: "",
	branch: "",
	baseRef: "",
	status: "running",
	reason: null,
	endReason: null,
	result: null,
	wakeAt: null,
	signal: null,
	inputs: {},
	stopAt: null,
	stopAfterStep: false,
	createdAt: 1,
	lastActivityAt: 1,
	endedAt: null,
	costUsd: 0,
	costEstimated: false,
	costMissing: 0,
	costCalls: 0,
	warnings: [],
	subflows: [],
	gates: [],
	neededYou: [],
	metrics: {
		wallMs: null,
		agentMs: 0,
		gateWaitMs: 0,
		tokens,
		costBasis: "unknown",
		prUrl: null,
	},
} as unknown as RunSummary;

function page(queryClient: InstanceType<typeof QueryClient>) {
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<TooltipProvider>
					<SidebarProvider>
						<RunPage runId="run-1" />
					</SidebarProvider>
				</TooltipProvider>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	return (
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>
	);
}

test("a run that a list already showed opens with its title and status before its details arrive", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(runQueries.latest(5).queryKey, [row]);
	render(page(queryClient));
	expect(
		await screen.findByRole("heading", { name: "Nightly report" }),
	).toBeTruthy();
	expect(screen.getByText("nightly-report")).toBeTruthy();
	expect(screen.queryByText("Run not available")).toBeNull();
});
