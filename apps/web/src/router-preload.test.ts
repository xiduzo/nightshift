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

type Router = ReturnType<typeof getRouter>;
const projectId = "p1";

test.each<[string, (router: Router) => Promise<unknown>, string[]]>([
	[
		"Flows",
		(router) =>
			router.preloadRoute({
				to: "/projects/$projectId/flows",
				params: { projectId },
			}),
		["flows.list", "schedules.list", "dashboard.summary", "settings.get"],
	],
	[
		"Knowledge",
		(router) =>
			router.preloadRoute({
				to: "/projects/$projectId/knowledge",
				params: { projectId },
			}),
		["knowledge.get"],
	],
	[
		"Runs",
		(router) =>
			router.preloadRoute({
				to: "/projects/$projectId/runs",
				params: { projectId },
			}),
		["runs.list"],
	],
	[
		"Settings",
		(router) => router.preloadRoute({ to: "/settings" }),
		["settings.get", "profiles.list"],
	],
	[
		"Secrets",
		(router) => router.preloadRoute({ to: "/secrets" }),
		["connections.list"],
	],
])(
	"a pointer on a link to %s starts the reads of its page",
	async (_page, hover, reads) => {
		await hover(getRouter());
		await settle();
		expect([...new Set(asked)].sort()).toEqual([...reads].sort());
	},
);
