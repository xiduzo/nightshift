import { afterAll, afterEach, expect, mock, test } from "bun:test";

import type { RunDetail, RunSummary } from "@nightshift/client";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const { cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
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

const detail = (more: Partial<RunSummary>): RunDetail =>
	({
		...row,
		...more,
		flow: {
			version: 1,
			inputs: [],
			outputs: [],
			start: "a",
			nodes: [],
			edges: [],
		},
		calledFlows: {},
		flowRevision: null,
		steps: [],
		traversals: {},
		calledTraversals: [],
		takeOverCommand: null,
		resumes: [],
		resumeStepId: null,
		commands: [],
		handOffs: [],
		variables: [],
		leases: [],
		services: [],
	}) as unknown as RunDetail;

test("a run that just started shows its first part while it gets ready", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(runQueries.get("run-1").queryKey, detail({}));
	render(page(queryClient));
	expect(await screen.findByText("Getting ready")).toBeTruthy();
	expect(screen.queryByText("No steps yet")).toBeNull();
});

test("a run that failed in its first part shows the failed part and why", async () => {
	const queryClient = new QueryClient();
	const reason =
		"Studio could not make the run's copy of the project. The project has no commits yet.";
	queryClient.setQueryData(
		runQueries.get("run-1").queryKey,
		detail({ status: "failed", reason, endedAt: 2 }),
	);
	render(page(queryClient));
	expect(await screen.findByText("Could not get ready")).toBeTruthy();
	expect(screen.getByText(reason, { exact: false })).toBeTruthy();
	expect(screen.queryByText("No steps yet")).toBeNull();
});

test("a topic of the run opens in the side panel and closes again", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(
		runQueries.get("run-1").queryKey,
		detail({ inputs: { issue: "PZ-12975" } }),
	);
	render(page(queryClient));
	const chip = await screen.findByRole("button", { name: /Inputs/ });
	expect(screen.queryByText("PZ-12975")).toBeNull();
	fireEvent.click(chip);
	expect(await screen.findByText("PZ-12975")).toBeTruthy();
	expect(chip.getAttribute("aria-pressed")).toBe("true");
	fireEvent.click(screen.getByRole("button", { name: "Close Inputs" }));
	expect(screen.queryByText("PZ-12975")).toBeNull();
	expect(screen.queryByRole("button", { name: /Variables/ })).toBeNull();
});

test("Show flow opens the flow of the run when its map is loaded", async () => {
	await import("./run-map");
	const queryClient = new QueryClient();
	queryClient.setQueryData(runQueries.get("run-1").queryKey, detail({}));
	render(page(queryClient));
	fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
	expect(screen.queryByText("The flow of this run")).toBeNull();
	fireEvent.click(await screen.findByRole("menuitem", { name: "Show flow" }));
	const slowMachine = { timeout: 20_000 };
	expect(
		await screen.findByText("The flow of this run", {}, slowMachine),
	).toBeTruthy();
	expect(await screen.findByRole("application", {}, slowMachine)).toBeTruthy();
}, 60_000);
