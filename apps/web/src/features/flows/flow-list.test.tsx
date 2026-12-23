import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const router = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
	...router,
	useNavigate: () => () => Promise.resolve(),
	Link: ({ children }: { children?: ReactNode }) => <a href="/">{children}</a>,
}));

const { act, cleanup, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { flowHealthQueries, flowQueries } = await import("./queries");
const { scheduleQueries } = await import("./schedules");
const { FlowList } = await import("./flow-list");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
});

const flow = (name: string) => ({
	name,
	path: name,
	description: null,
	nodeCount: 3,
	errorCount: 0,
	inputs: [],
	callers: [],
	devices: { ids: [] },
	nodeTypes: [],
	gateCount: 0,
	signals: [],
});

const lastRun = (runId: string, status: "finished" | "failed") => ({
	runId,
	status,
	startedAt: 1_780_000_000_000,
	cleaner: null,
	ms: 60_000,
	costUsd: 0.5,
	energy: null,
});

const health = (rows: { name: string; lastRuns: unknown[] }[]) => ({
	flowHealth: { rows },
});

const cardOf = (container: HTMLElement, name: string) =>
	[...container.querySelectorAll("[data-slot=card]")].find((card) =>
		card.textContent?.includes(name),
	)?.textContent ?? "";

test("a card shows the new run of its flow, and the other cards keep their runs", async () => {
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	const summary = flowHealthQueries.summary({ projectId: "p1" }).queryKey;
	client.setQueryData(flowQueries.list("p1").queryKey, [
		flow("research"),
		flow("outreach"),
	] as never);
	client.setQueryData(scheduleQueries.listLive("p1").queryKey, {
		schedules: [],
		issues: [],
	} as never);
	client.setQueryData(
		summary,
		health([
			{ name: "research", lastRuns: [lastRun("r1", "finished")] },
			{ name: "outreach", lastRuns: [] },
		]) as never,
	);
	const view = render(
		<QueryClientProvider client={client}>
			<TooltipProvider>
				<FlowList projectId="p1" />
			</TooltipProvider>
		</QueryClientProvider>,
	);
	expect(cardOf(view.container, "research")).toContain("Finished");
	expect(cardOf(view.container, "research")).not.toContain("Failed");
	expect(cardOf(view.container, "outreach")).toContain("Never run");

	await act(async () => {
		client.setQueryData(
			summary,
			health([
				{
					name: "research",
					lastRuns: [lastRun("r2", "failed"), lastRun("r1", "finished")],
				},
				{ name: "outreach", lastRuns: [] },
			]) as never,
		);
		await new Promise((done) => setTimeout(done, 0));
	});

	expect(cardOf(view.container, "research")).toContain("Failed");
	expect(cardOf(view.container, "research")).toContain("Finished");
	expect(cardOf(view.container, "outreach")).toContain("Never run");
});
