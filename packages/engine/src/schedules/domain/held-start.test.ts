import { expect, test } from "bun:test";
import { utc } from "@nightshift/time/testing";
import { waitEnd } from "./held-start";

const due = utc(2026, 11, 3, 21);

test("a schedule without a wait has no end of a wait", () => {
	expect(waitEnd({}, due)).toBeNull();
});

test("the wait ends its minutes after the time it was due", () => {
	expect(waitEnd({ cleanerWaitMinutes: 360 }, due)).toBe(utc(2026, 11, 4, 3));
});

test("the wait never goes past the Stop Time", () => {
	expect(
		waitEnd({ cleanerWaitMinutes: 360, stopAt: "01:00", timeZone: "UTC" }, due),
	).toBe(utc(2026, 11, 4, 1));
});
