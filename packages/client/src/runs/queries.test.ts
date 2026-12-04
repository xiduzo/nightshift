import { describe, expect, test } from "bun:test";

import { createApiClient, createQueryUtils } from "../api";
import { createRunQueries, nextRunCursor } from "./queries";

const orpc = createQueryUtils(
	createApiClient({ baseUrl: "http://localhost:3000" }),
);
const runs = createRunQueries(orpc);

const run = (id: string, createdAt: number, lastActivityAt = createdAt) => ({
	id,
	createdAt,
	lastActivityAt,
});

describe("the pages of a run list", () => {
	test("a full page goes on after its last run", () => {
		expect(nextRunCursor([run("b", 2), run("a", 1)], 2)).toEqual(run("a", 1));
	});

	test("a short page is the last", () => {
		expect(nextRunCursor([run("a", 1)], 2)).toBeUndefined();
	});

	test("a list by activity goes on after its last run's activity", () => {
		const page = [run("a", 1, 9), run("b", 2, 8)];
		expect(nextRunCursor(page, 2)).toEqual(run("b", 2, 8));
	});
});

describe("the starts that wait for a cleaner hour", () => {
	test("list those of one project, or of the whole Space", () => {
		expect(runs.held("p1").queryKey).toEqual(
			orpc.runs.held.queryKey({ input: { projectId: "p1" } }),
		);
		expect(runs.held().queryKey).toEqual(
			orpc.runs.held.queryKey({ input: {} }),
		);
	});

	test("are read again every minute, so a start that began leaves the list", () => {
		expect(runs.held("p1").refetchInterval).toBe(60_000);
	});
});
