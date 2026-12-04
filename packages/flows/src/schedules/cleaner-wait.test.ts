import { expect, test } from "bun:test";
import {
	CLEANER_WAIT_CHOICES,
	cleanerWaitMinutesSchema,
	DEFAULT_CLEANER_WAIT_MINUTES,
} from "./cleaner-wait";

test("a wait is from 15 minutes to 24 hours, in whole minutes", () => {
	expect(cleanerWaitMinutesSchema.safeParse(15).success).toBe(true);
	expect(cleanerWaitMinutesSchema.safeParse(1440).success).toBe(true);
	expect(cleanerWaitMinutesSchema.safeParse(14).error?.issues[0]?.message).toBe(
		"Wait at least 15 minutes.",
	);
	expect(
		cleanerWaitMinutesSchema.safeParse(1441).error?.issues[0]?.message,
	).toBe("Wait at most 1440 minutes (24 hours).");
	expect(cleanerWaitMinutesSchema.safeParse(60.5).success).toBe(false);
});

test("the default wait and every choice are valid waits", () => {
	for (const minutes of [
		DEFAULT_CLEANER_WAIT_MINUTES,
		...CLEANER_WAIT_CHOICES,
	]) {
		expect(cleanerWaitMinutesSchema.safeParse(minutes).success).toBe(true);
	}
	expect(
		CLEANER_WAIT_CHOICES.some(
			(minutes) => minutes === DEFAULT_CLEANER_WAIT_MINUTES,
		),
	).toBe(true);
});
