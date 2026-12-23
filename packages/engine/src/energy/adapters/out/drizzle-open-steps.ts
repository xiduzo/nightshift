import type { Database } from "@nightshift/db";
import { event, run, runFacts, step } from "@nightshift/db/schema";
import { asDate, DAY_MS } from "@nightshift/time";
import { and, eq, gt, isNull, notExists, or, sql } from "drizzle-orm";
import type { OpenSteps } from "../../application/ports";

export type DrizzleOpenStepsDeps = {
	db: Database;
	walkerId(): Promise<string>;
	now(): number;
};

export function drizzleOpenSteps(deps: DrizzleOpenStepsDeps): OpenSteps {
	const { db } = deps;
	let everyRunHasFacts = false;

	async function someRunHasNoFacts(): Promise<boolean> {
		const [row] = await db
			.select({ id: run.id })
			.from(run)
			.where(
				notExists(
					db
						.select({ id: runFacts.runId })
						.from(runFacts)
						.where(eq(runFacts.runId, run.id)),
				),
			)
			.limit(1);
		return row !== undefined;
	}

	function openHere(self: string) {
		return and(
			eq(step.deviceId, self),
			eq(run.walkerId, self),
			gt(step.createdAt, asDate(deps.now() - DAY_MS)),
			notExists(
				db
					.select({ seq: event.seq })
					.from(event)
					.where(and(eq(event.stepId, step.id), eq(event.type, "StepEnded"))),
			),
		);
	}

	const inStepOrder = sql`${step}.rowid`;

	return {
		async here() {
			const self = await deps.walkerId();
			everyRunHasFacts ||= !(await someRunHasNoFacts());
			if (!everyRunHasFacts) {
				return db
					.select({ runId: step.runId, stepId: step.id })
					.from(step)
					.innerJoin(run, eq(run.id, step.runId))
					.where(openHere(self))
					.orderBy(inStepOrder);
			}
			return db
				.select({ runId: step.runId, stepId: step.id })
				.from(runFacts)
				.crossJoin(run)
				.crossJoin(step)
				.where(
					and(
						or(isNull(runFacts.openParts), gt(runFacts.openParts, 0)),
						eq(run.id, runFacts.runId),
						eq(step.runId, run.id),
						openHere(self),
					),
				)
				.orderBy(inStepOrder);
		},
	};
}
