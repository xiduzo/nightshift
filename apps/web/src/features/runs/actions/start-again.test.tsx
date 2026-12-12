import { afterAll, afterEach, expect, mock, test } from "bun:test";

const realFetch = globalThis.fetch;
const asked: { url: string; body: string }[] = [];
let preview: unknown = null;
globalThis.fetch = (async (
	input: Request | string | URL,
	init?: RequestInit,
) => {
	const url = input instanceof Request ? input.url : String(input);
	const body =
		input instanceof Request ? await input.text() : String(init?.body ?? "");
	asked.push({ url, body });
	const answer = url.endsWith("/againPreview") ? preview : { id: "run-new" };
	return answer === null
		? new Response("{}", { status: 409 })
		: new Response(JSON.stringify({ json: answer }), {
				status: 200,
				headers: { "content-type": "application/json" },
			});
}) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const went: unknown[] = [];
const router = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
	...router,
	useNavigate: () => (to: unknown) => {
		went.push(to);
	},
}));
const { act, cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { StartAgain } = await import("./start-again");

afterEach(() => {
	cleanup();
	asked.length = 0;
	went.length = 0;
	preview = null;
});
afterAll(() => {
	globalThis.fetch = realFetch;
});

const settle = () =>
	act(async () => {
		await new Promise((done) => setTimeout(done, 30));
	});

const shown = () =>
	render(
		<QueryClientProvider
			client={
				new QueryClient({
					defaultOptions: {
						queries: { retry: false },
						mutations: { retry: false },
					},
				})
			}
		>
			<StartAgain runId="run-1" />
		</QueryClientProvider>,
	);

test("says how many steps the new run keeps, starts it, and opens its page", async () => {
	preview = {
		kept: 4,
		resumesAt: ["Review"],
		why: '"Review" is not the same in the newest flow.',
	};
	shown();
	await settle();

	expect(
		screen.getByText(
			'The new run keeps 4 finished steps and goes on at "Review".',
		),
	).toBeTruthy();
	fireEvent.click(
		screen.getByRole("button", { name: "Start again with the newest flow" }),
	);
	await settle();

	const start = asked.find(({ url }) => url.endsWith("/startAgain"));
	expect(start?.body).toContain('"runId":"run-1"');
	expect(went).toEqual([{ to: "/runs/$runId", params: { runId: "run-new" } }]);
});

test("shows no button when Night Shift refuses the run", async () => {
	shown();
	await settle();

	expect(asked.some(({ url }) => url.endsWith("/againPreview"))).toBe(true);
	expect(screen.queryByRole("button")).toBeNull();
});
