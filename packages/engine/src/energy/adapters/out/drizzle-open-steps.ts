import type { Database } from "@nightshift/db";
import { event, run, step } from "@nightshift/db/schema";
import { asDate, DAY_MS } from "@nightshift/time";
import { and, eq, gt, notExists } from "drizzle-orm";
import type { OpenSteps } from "../../application/ports";

export type DrizzleOpenStepsDeps = {
	db: Database;
	walkerId(): Promise<string>;
	now(): number;
};

export function drizzleOpenSteps(deps: DrizzleOpenStepsDeps): OpenSteps {
	const { db } = deps;
	return {
		async here() {
			const self = await deps.walkerId();
			return db
				.select({ runId: step.runId, stepId: step.id })
				.from(step)
				.innerJoin(run, eq(run.id, step.runId))
				.where(
					and(
						eq(step.deviceId, self),
						eq(run.walkerId, self),
						gt(step.createdAt, asDate(deps.now() - DAY_MS)),
						notExists(
							db
								.select({ seq: event.seq })
								.from(event)
								.where(
									and(eq(event.stepId, step.id), eq(event.type, "StepEnded")),
								),
						),
					),
				);
		},
	};
}
