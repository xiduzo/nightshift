import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { ComponentProps } from "react";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const routerModule = { ...(await import("@tanstack/react-router")) };
mock.module("@tanstack/react-router", () => ({
	...routerModule,
	Link: ({
		to,
		params: _params,
		...props
	}: ComponentProps<"a"> & { to: string; params?: unknown }) => (
		<a href={to} {...props} />
	),
}));

const { act, cleanup, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} = await import("@tanstack/react-router");
const { projectQueries } = await import("@/features/projects");
const { SidebarProvider } = await import("@nightshift/ui/components/sidebar");
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { AppSidebar } = await import("./app-sidebar");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
	mock.module("@tanstack/react-router", () => routerModule);
});

const project = (id: string, name: string) => ({
	id,
	name,
	runs: { total: 0, statuses: {}, last: null, nextWakeAt: null, ranges: [] },
});

async function sidebarAt(path: string) {
	const client = new QueryClient({
		defaultOptions: {
			queries: { retry: false, staleTime: Number.POSITIVE_INFINITY },
		},
	});
	client.setQueryData(projectQueries.list().queryKey, [
		project("p1", "Research"),
		project("p2", "Outreach"),
	] as never);
	const root = createRootRoute({
		component: () => (
			<TooltipProvider>
				<SidebarProvider>
					<AppSidebar />
				</SidebarProvider>
			</TooltipProvider>
		),
	});
	const router = createRouter({
		routeTree: root.addChildren(
			[
				"/",
				"/inbox",
				"/settings",
				"/projects/$projectId",
				"/projects/$projectId/flows",
				"/projects/$projectId/runs",
			].map((route) =>
				createRoute({ getParentRoute: () => root, path: route }),
			),
		),
		history: createMemoryHistory({ initialEntries: [path] }),
	});
	const view = render(
		<QueryClientProvider client={client}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	const go = (to: string) =>
		act(async () => {
			await router.navigate({ to } as never);
			await new Promise((done) => setTimeout(done, 0));
		});
	await go(path);
	const active = () =>
		[...view.container.querySelectorAll("[data-active]")]
			.filter((element) => element.getAttribute("data-active") !== "false")
			.map((element) => element.textContent?.trim());
	return { go, active };
}

test("the sidebar marks the page that is open, and follows each move", async () => {
	const { go, active } = await sidebarAt("/");
	expect(active()).toEqual(["Home"]);

	await go("/inbox?gate=g1");
	expect(active()).toEqual(["Inbox"]);

	await go("/projects/p1");
	expect(active()).toEqual(["Research"]);

	await go("/projects/p1/flows?find=night");
	expect(active()).toEqual(["Flows"]);

	await go("/projects/p2/runs");
	expect(active()).toEqual(["Runs"]);

	await go("/settings");
	expect(active()).toEqual([expect.stringContaining("Settings")]);

	await go("/");
	expect(active()).toEqual(["Home"]);
});
