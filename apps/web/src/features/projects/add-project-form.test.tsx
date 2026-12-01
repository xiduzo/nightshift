import { afterAll, afterEach, expect, mock, test } from "bun:test";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const { act, cleanup, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { projectQueries } = await import("./queries");
const { AddProjectDialog } = await import("./add-project-form");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
});

const tabs = () =>
	[...document.querySelectorAll('[role="tab"]')].map((tab) =>
		tab.textContent?.trim(),
	);

test("the form waits for what this computer offers before it shows a way to add", async () => {
	const client = new QueryClient({
		defaultOptions: {
			queries: { retry: false, staleTime: Number.POSITIVE_INFINITY },
		},
	});
	render(
		<QueryClientProvider client={client}>
			<AddProjectDialog open onOpenChange={() => {}} />
		</QueryClientProvider>,
	);
	await act(() => new Promise((done) => setTimeout(done, 50)));
	expect(tabs()).toEqual([]);

	await act(async () => {
		client.setQueryData(projectQueries.sources().queryKey, {
			folderPicker: false,
			gitHub: "missing",
		});
		await new Promise((done) => setTimeout(done, 50));
	});
	expect(tabs()).toEqual(["GitHub", "No folder"]);
});
