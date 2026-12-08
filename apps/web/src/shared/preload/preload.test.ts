import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

import { preloadInfiniteQuery, preloadQuery } from "./preload";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("starting a page's data early", () => {
	const browser = globalThis as { window?: unknown };
	const page = browser.window;
	let calls = 0;
	const runQuery = (fail = false) => ({
		queryKey: ["runs", "get", "run-1"],
		queryFn: async () => {
			calls += 1;
			if (fail) throw new Error("The run is gone");
			return { id: "run-1" };
		},
	});

	beforeEach(() => {
		calls = 0;
		browser.window = globalThis;
	});
	afterEach(() => {
		browser.window = page;
	});

	test("loads what is not in the cache yet", async () => {
		const queryClient = new QueryClient();
		preloadQuery(queryClient, runQuery());
		await settle();
		expect(calls).toBe(1);
		expect(
			queryClient.getQueryData<{ id: string }>(["runs", "get", "run-1"]),
		).toEqual({
			id: "run-1",
		});
	});

	test("leaves what is in the cache to the page", async () => {
		const queryClient = new QueryClient();
		queryClient.setQueryData(["runs", "get", "run-1"], { id: "run-1" });
		preloadQuery(queryClient, runQuery());
		await settle();
		expect(calls).toBe(0);
	});

	test("does not throw on a failure: the page shows it", async () => {
		const queryClient = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		expect(() => preloadQuery(queryClient, runQuery(true))).not.toThrow();
		await settle();
		expect(
			queryClient.getQueryState(["runs", "get", "run-1"])?.error?.message,
		).toBe("The run is gone");
	});

	test("loads the first page of a list that pages", async () => {
		const queryClient = new QueryClient();
		const key = ["runs", "list", "p1"];
		preloadInfiniteQuery(queryClient, {
			queryKey: key,
			queryFn: async ({ pageParam }: { pageParam: number }) => {
				calls += 1;
				return [`run-${pageParam}`];
			},
			initialPageParam: 0,
			getNextPageParam: (_last: string[], pages: string[][]) => pages.length,
		});
		await settle();
		expect(calls).toBe(1);
		expect(queryClient.getQueryData(key)).toEqual({
			pages: [["run-0"]],
			pageParams: [0],
		});
	});

	test("loads nothing on the server, which has no session", async () => {
		delete browser.window;
		const queryClient = new QueryClient();
		preloadQuery(queryClient, runQuery());
		await settle();
		expect(calls).toBe(0);
	});
});
