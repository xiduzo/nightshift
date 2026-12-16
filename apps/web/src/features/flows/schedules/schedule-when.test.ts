import { expect, test } from "bun:test";
import { latestStart, waitUntilLatest } from "./schedule-when";

test("the latest start is the start time plus the wait, past midnight too", () => {
	expect(latestStart("22:00", "360")).toBe("04:00");
	expect(latestStart("09:30", "60")).toBe("10:30");
	expect(latestStart("22:00", "")).toBe("");
});

test("a latest start gives the wait back, at least 15 minutes", () => {
	expect(waitUntilLatest("22:00", "04:00")).toBe("360");
	expect(waitUntilLatest("22:00", "22:05")).toBe("15");
	expect(waitUntilLatest("22:00", "22:00")).toBe("1440");
	expect(waitUntilLatest("22:00", "")).toBeNull();
});
