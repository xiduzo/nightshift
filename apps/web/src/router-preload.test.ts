import { afterAll, beforeEach, expect, mock, test } from "bun:test";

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
const { getRouter } = await import("./router");

afterAll(() => {
	globalThis.fetch = realFetch;
});
beforeEach(() => {
	asked.length = 0;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

test.each([
	[
		"/projects/p1/flows",
		["flows.list", "schedules.list", "dashboard.summary", "settings.get"],
	],
	["/projects/p1/knowledge", ["knowledge.get"]],
	["/projects/p1/runs", ["runs.list"]],
	["/settings", ["settings.get", "profiles.list"]],
	["/secrets", ["connections.list"]],
])(
	"a pointer on a link to %s starts the reads of its page",
	async (href, reads) => {
		const router = getRouter();
		await router.preloadRoute({ href });
		await settle();
		expect([...new Set(asked)].sort()).toEqual([...reads].sort());
	},
);
