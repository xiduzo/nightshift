import { describe, expect, test } from "bun:test";
import { HOUR_MS, MINUTE_MS } from "@nightshift/time";
import {
	type HeldStart,
	openHeldStarts,
	waitProblem,
	waitUntil,
} from "./held-start";

const T0 = 1_796_252_400_000;

function aHold(holdId: string, startAt: number): HeldStart {
	return {
		holdId,
		spaceId: "s1",
		projectId: "p1",
		walkerId: "here",
		input: { projectId: "p1", flowName: "night" },
		startedBy: null,
		trigger: null,
		at: T0,
		startAt,
		latest: T0 + 6 * HOUR_MS,
		share: 50,
	};
}

describe("the end of a wait", () => {
	test("ends its minutes after it began", () => {
		expect(waitUntil(T0, 360, undefined)).toBe(T0 + 6 * HOUR_MS);
	});

	test("never goes past the stop time", () => {
		expect(waitUntil(T0, 360, T0 + 90 * MINUTE_MS)).toBe(T0 + 90 * MINUTE_MS);
	});

	test("is from 15 minutes to 24 hours", () => {
		expect(waitProblem(15)).toBeNull();
		expect(waitProblem(1440)).toBeNull();
		expect(waitProblem(5)).toBe("Wait at least 15 minutes.");
		expect(waitProblem(2000)).toBe("Wait at most 1440 minutes (24 hours).");
	});
});

describe("the open held starts", () => {
	test("are the held starts that did not end, the first start first", () => {
		const open = openHeldStarts();
		open.apply({ kind: "held", ...aHold("late", T0 + 3 * HOUR_MS) });
		open.apply({ kind: "held", ...aHold("early", T0 + HOUR_MS) });
		open.apply({ kind: "held", ...aHold("gone", T0 + 2 * HOUR_MS) });
		open.apply({
			kind: "ended",
			holdId: "gone",
			how: "cancelled",
			runId: null,
			error: null,
		});
		expect(open.list().map((held) => held.holdId)).toEqual(["early", "late"]);
	});
});
