import { describe, expect, test } from "bun:test";

import { createApiClient, createQueryUtils } from "../api";
import { createDashboardQueries, readerTimeZone } from "./queries";

const orpc = createQueryUtils(
	createApiClient({ baseUrl: "http://localhost:3000" }),
);
const dashboard = createDashboardQueries(orpc);

describe("the dashboard query", () => {
	test("asks for the numbers on this screen's clock", () => {
		const options = dashboard.summary({ projectId: "p1" });
		const [, { input }] = options.queryKey as unknown as [
			unknown,
			{ input: unknown },
		];
		expect(input).toEqual({ projectId: "p1", timeZone: readerTimeZone() });
		expect(readerTimeZone()).toBeString();
	});

	test("polls every 5 minutes: the live cache reads it again with the runs", () => {
		expect(dashboard.summary().refetchInterval).toBe(300_000);
		expect(dashboard.summary({ everySpace: true }).refetchInterval).toBe(
			300_000,
		);
		expect(dashboard.changes("p1", "night", 7).refetchInterval).toBe(300_000);
	});

	test("keeps the keys of its procedures", () => {
		expect(dashboard.changes("p1", "night", 7).queryKey).toEqual(
			orpc.dashboard.changes.queryKey({
				input: {
					projectId: "p1",
					flowName: "night",
					range: 7,
					timeZone: readerTimeZone(),
				},
			}),
		);
	});
});

describe("the energy of one run", () => {
	test("a running run reads its energy sooner than one that ended", () => {
		expect(dashboard.runEnergy("r1", true).staleTime).toBe(15_000);
		expect(dashboard.runEnergy("r1", false).staleTime).toBe(60_000);
		expect(dashboard.runEnergy("r1", false).queryKey).toEqual(
			orpc.dashboard.runEnergy.queryKey({ input: { runId: "r1" } }),
		);
	});

	test("the forecast is read every minute while the run runs, and not after", () => {
		const running = dashboard.runForecast("r1", true);
		expect([running.enabled, running.refetchInterval]).toEqual([true, 60_000]);
		const ended = dashboard.runForecast("r1", false);
		expect([ended.enabled, ended.refetchInterval]).toEqual([false, false]);
	});

	test("the energy of the profiles of a node keeps for 5 minutes", () => {
		const input = {
			projectId: "p1",
			flowName: "night",
			nodeId: "n",
			profile: "opus",
		};
		expect(dashboard.profileEnergy(input).staleTime).toBe(300_000);
		expect(dashboard.profileEnergy(input).queryKey).toEqual(
			orpc.dashboard.profileEnergy.queryKey({ input }),
		);
	});
});
