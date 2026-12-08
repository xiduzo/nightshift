import { afterAll, expect, mock, test } from "bun:test";

const realFetch = globalThis.fetch;
const asked: string[] = [];
globalThis.fetch = (async (
	input: Request | string | URL,
	init?: RequestInit,
) => {
	const body =
		input instanceof Request ? await input.text() : String(init?.body ?? "");
	const url = input instanceof Request ? input.url : String(input);
	for (const [, path] of `${url} ${body}`.matchAll(/\/rpc\/([a-zA-Z/]+)/g)) {
		if (path !== "__batch__") asked.push(path.replaceAll("/", "."));
	}
	return new Promise<Response>(() => {});
}) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const { render, waitFor } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } =
	await import("@tanstack/react-router");
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { QuickRunDialog } = await import("./new-run-form");

afterAll(() => {
	globalThis.fetch = realFetch;
});

test("the Quick run dialog asks where a run can go as it opens, with the agents it lists", async () => {
	const router = createRouter({
		routeTree: createRootRoute({
			component: () => (
				<TooltipProvider>
					<QuickRunDialog projectId="p1" open onOpenChange={() => {}} />
				</TooltipProvider>
			),
		}),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	await waitFor(() => expect(asked).toContain("runs.devices"));
});
