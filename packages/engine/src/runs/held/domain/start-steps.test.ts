import { describe, expect, test } from "bun:test";
import { Refusal } from "@nightshift/refusal";
import { HOUR_MS } from "@nightshift/time";
import type { HeldStart, HeldStartEnded } from "./held-start";
import { type HourPick, holdOrStart, startHeld } from "./start-steps";

const T0 = 1_796_252_400_000;
const NIGHT = { projectId: "p1", flowName: "night", startedBy: "ada" };

function hold(pick: HourPick) {
	const held: HeldStart[] = [];
	const run = holdOrStart(
		{
			spaceId: "s1",
			input: NIGHT,
			trigger: null,
			at: T0,
			latest: T0 + 6 * HOUR_MS,
		},
		{
			pick: async () => pick,
			start: async () => "a run",
			walkerId: async () => "here",
			newId: () => "hold-1",
			held: async (start) => {
				held.push(start);
			},
		},
	);
	return { run, held };
}

describe("a start that may wait", () => {
	test("waits for the picked hour, and keeps the person apart", async () => {
		const { run, held } = hold({
			at: T0 + HOUR_MS,
			share: 61,
			source: "forecast",
			now: false,
		});
		expect(await run).toMatchObject({ kind: "held" });
		expect(held).toEqual([
			{
				holdId: "hold-1",
				spaceId: "s1",
				projectId: "p1",
				walkerId: "here",
				input: { projectId: "p1", flowName: "night" },
				startedBy: "ada",
				trigger: null,
				at: T0,
				startAt: T0 + HOUR_MS,
				latest: T0 + 6 * HOUR_MS,
				share: 61,
			},
		]);
	});

	test("starts now when this hour is the best, or without a pick", async () => {
		for (const pick of <HourPick[]>[
			{ at: T0, share: 70, source: "forecast", now: true },
			null,
		]) {
			const { run, held } = hold(pick);
			expect(await run).toEqual({ kind: "run", run: "a run" });
			expect(held).toEqual([]);
		}
	});
});

describe("a held start that starts", () => {
	const held: HeldStart = {
		holdId: "h1",
		spaceId: "s1",
		projectId: "p1",
		walkerId: "here",
		input: { projectId: "p1", flowName: "night" },
		startedBy: "ada",
		trigger: null,
		at: T0,
		startAt: T0 + HOUR_MS,
		latest: T0 + 6 * HOUR_MS,
		share: 61,
	};

	test("starts its run as its person, and ends with the run", async () => {
		const ends: (HeldStartEnded & { projectId: string })[] = [];
		const runs: unknown[] = [];
		const started = await startHeld(held, "time", {
			scheduled: async () => ({ id: "scheduled" }),
			run: async (input) => {
				runs.push(input);
				return { id: "run-1" };
			},
			ended: async (end) => {
				ends.push(end);
			},
		});
		expect(started).toEqual({ runId: "run-1" });
		expect(runs).toEqual([{ ...NIGHT, spaceId: "s1" }]);
		expect(ends).toEqual([
			{
				holdId: "h1",
				projectId: "p1",
				how: "time",
				runId: "run-1",
				error: null,
			},
		]);
	});

	test("ends with the words of a refusal, and hands back the cause", async () => {
		const refused = new Refusal("conflict", "The run cap is reached.");
		const ends: (HeldStartEnded & { projectId: string })[] = [];
		const started = await startHeld(held, "person", {
			scheduled: async () => ({ id: "scheduled" }),
			run: async () => {
				throw refused;
			},
			ended: async (end) => {
				ends.push(end);
			},
		});
		expect(started).toEqual({ cause: refused });
		expect(ends).toMatchObject([
			{ how: "person", runId: null, error: "The run cap is reached." },
		]);
	});

	test("a held start of a schedule starts with its trigger", async () => {
		const trigger = {
			kind: "schedule",
			scheduleId: "nightly",
			at: T0,
		} as const;
		const scheduled: unknown[] = [];
		await startHeld({ ...held, trigger }, "time", {
			scheduled: async (input, by) => {
				scheduled.push({ input, by });
				return { id: "scheduled" };
			},
			run: async () => ({ id: "run" }),
			ended: async () => {},
		});
		expect(scheduled).toEqual([{ input: NIGHT, by: trigger }]);
	});
});
