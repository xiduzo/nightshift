import { isTimeZone } from "@nightshift/engine";
import { z } from "zod";

export const timeZoneSchema = z
	.string()
	.refine(isTimeZone, {
		message: "Choose a time zone such as Europe/Amsterdam.",
	})
	.default("UTC");

export const dayRangeSchema = z.literal([7, 30, 90]);

export const spreadSchema = z.object({
	min: z.number(),
	q1: z.number(),
	median: z.number(),
	q3: z.number(),
	max: z.number(),
	count: z.number(),
});

export const cleanerCountSchema = z.object({ in: z.number(), of: z.number() });

export const topRows = <T extends z.ZodType>(row: T) =>
	z.object({ rows: z.array(row), count: z.number() });
