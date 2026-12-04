import { z } from "zod";

const MIN_CLEANER_WAIT_MINUTES = 15;
const MAX_CLEANER_WAIT_MINUTES = 24 * 60;

export const DEFAULT_CLEANER_WAIT_MINUTES = 6 * 60;

export const CLEANER_WAIT_CHOICES = [60, 180, 360, 720] as const;

export const cleanerWaitMinutesSchema = z
	.number()
	.int("Use whole minutes, for example 360 for 6 hours.")
	.min(MIN_CLEANER_WAIT_MINUTES, "Wait at least 15 minutes.")
	.max(MAX_CLEANER_WAIT_MINUTES, "Wait at most 1440 minutes (24 hours).");
