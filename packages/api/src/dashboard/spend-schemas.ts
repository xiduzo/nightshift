import {
	COST_STEADINESS,
	HELP_AGENTS,
	PREDICT_MEASURES,
	SAVING_KINDS,
	type SpaceSpend,
} from "@nightshift/engine";
import { z } from "zod";

import { exact } from "../output";
import {
	cleanerCountSchema,
	dayRangeSchema,
	spreadSchema,
} from "./measure-schemas";

const spendStepRefSchema = z.object({
	nodeId: z.string(),
	via: z.string().optional(),
});

export const spaceSpendSchema = exact<SpaceSpend>()(
	z.object({
		at: z.number(),
		ranges: z.array(
			z.object({
				range: dayRangeSchema,
				total: z.number(),
				ms: z.number(),
				runs: z.number(),
				unknown: z.number(),
				perNight: z.array(
					z.object({
						night: z.number(),
						costUsd: z.number(),
						saves: z.number(),
						wh: z.number().nullable(),
					}),
				),
				flows: z.array(
					z.object({
						key: z.string(),
						projectId: z.string(),
						flow: z.string(),
						runs: z.number(),
						spent: z.number(),
						usual: spreadSchema.nullable(),
						time: spreadSchema.nullable(),
						tokens: spreadSchema.nullable(),
						energy: spreadSchema.nullable(),
						nothing: z.object({
							runs: z.number(),
							time: spreadSchema.nullable(),
						}),
						steady: z.object({
							time: z.enum(COST_STEADINESS).nullable(),
							tokens: z.enum(COST_STEADINESS).nullable(),
							energy: z.enum(COST_STEADINESS).nullable(),
						}),
						score: z
							.object({
								steadiness: z.enum(COST_STEADINESS),
								by: z.enum(PREDICT_MEASURES),
							})
							.nullable(),
						saves: z.number(),
						savesWh: z.number().nullable(),
						energyWh: z.number().nullable(),
						measuredWh: z.number(),
						cleaner: cleanerCountSchema.nullable(),
					}),
				),
				quick: z.object({ runs: z.number(), spent: z.number() }),
				savings: z.array(
					z.object({
						key: z.string(),
						kind: z.enum(SAVING_KINDS),
						projectId: z.string(),
						flow: z.string(),
						saves: z.number(),
						runs: z.number(),
						of: z.number(),
						runId: z.string(),
						energyWh: z.number().nullable(),
						ms: z.number(),
						step: spendStepRefSchema.optional(),
					}),
				),
				saves: z.number(),
				savesWh: z.number().nullable(),
				savesMs: z.number(),
				energy: z.object({
					wh: z.number().nullable(),
					measuredWh: z.number(),
					cleaner: cleanerCountSchema.nullable(),
					waits: z.array(
						z.object({
							key: z.string(),
							projectId: z.string(),
							flow: z.string(),
							outside: z.number(),
							of: z.number(),
						}),
					),
				}),
				help: z.object({
					total: z.number(),
					answers: z.number(),
					unknown: z.number(),
					agents: z.array(
						z.object({
							agent: z.enum(HELP_AGENTS),
							answers: z.number(),
							costUsd: z.number(),
						}),
					),
				}),
			}),
		),
		helpThisMonth: z.number(),
	}),
);
