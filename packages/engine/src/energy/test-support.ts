import { event, project, run, runFacts, step } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate, DAY_MS, HOUR_MS, MINUTE_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import { and, asc, eq, gt, notExists } from "drizzle-orm";
import { parseEventRow } from "../log";
import { appendEvent } from "../testing/append-event";
import { insertRunRows } from "../testing/run-rows";
import { localSpaceId } from "../testing/test-support";
import { drizzleOpenSteps } from "./adapters/out/drizzle-open-steps";
import type { GridPoint } from "./domain/cleaner-hours";
import type { MeasuredStep, OpenStep } from "./domain/step-meter";

export const AMSTERDAM = "Europe/Amsterdam";
export const MIDNIGHT = utc(2026, 11, 2, 23);
export const HERE = "device-here";

export function forecastDay(shares: number[], start = MIDNIGHT): GridPoint[] {
	return shares.flatMap((share, hour) =>
		[0, 15, 30, 45].map((minute) => ({
			at: start + hour * HOUR_MS + minute * MINUTE_MS,
			sun: share / 4,
			wind: share - share / 4,
		})),
	);
}

export const RISING = Array.from({ length: 24 }, (_, hour) => hour);

type Where = { walkerId?: string; deviceId?: string; at?: number };

export async function stepsGround(clock: () => number = () => MIDNIGHT) {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	await db
		.insert(project)
		.values({ id: "p1", spaceId, name: "p1", folder: false });
	const log = {
		append: (input: Parameters<typeof appendEvent>[1]) =>
			appendEvent(db, input, HERE),
	};
	const runs = new Set<string>();
	return {
		db,
		steps: drizzleOpenSteps({ db, walkerId: async () => HERE, now: clock }),
		newSteps: () =>
			drizzleOpenSteps({ db, walkerId: async () => HERE, now: clock }),
		scannedSteps: () =>
			db
				.select({ runId: step.runId, stepId: step.id })
				.from(step)
				.innerJoin(run, eq(run.id, step.runId))
				.where(
					and(
						eq(step.deviceId, HERE),
						eq(run.walkerId, HERE),
						gt(step.createdAt, asDate(clock() - DAY_MS)),
						notExists(
							db
								.select({ seq: event.seq })
								.from(event)
								.where(
									and(eq(event.stepId, step.id), eq(event.type, "StepEnded")),
								),
						),
					),
				),
		async loseFacts(runId: string) {
			await db.delete(runFacts).where(eq(runFacts.runId, runId));
		},
		log,
		async startStep({ runId, stepId }: OpenStep, where: Where = {}) {
			if (!runs.has(runId)) {
				const walkerId = where.walkerId ?? HERE;
				await insertRunRows(db, {
					id: runId,
					spaceId,
					projectId: "p1",
					flow: "{}",
					title: runId,
					worktreePath: `/w/${runId}`,
					branch: runId,
					baseRef: "main",
					walkerId,
					deviceId: walkerId,
					deviceNames: JSON.stringify({ [walkerId]: "Mac" }),
				});
			}
			if (!runs.has(runId)) {
				await log.append({
					type: "RunStarted",
					runId,
					payload: {
						projectId: "p1",
						flowName: "f",
						title: runId,
						start: stepId,
						inputs: {},
					},
				});
			}
			runs.add(runId);
			await db.insert(step).values({
				id: stepId,
				spaceId,
				runId,
				nodeId: stepId,
				nodeType: "agent",
				visit: 1,
				transcriptPath: `/t/${stepId}`,
				deviceId: where.deviceId ?? HERE,
				createdAt: asDate(where.at ?? clock()),
			});
			await log.append({
				type: "StepStarted",
				runId,
				stepId,
				payload: {
					nodeId: stepId,
					nodeType: "agent",
					visit: 1,
					transcriptPath: `/t/${stepId}`,
					deviceId: where.deviceId ?? HERE,
					logPath: null,
				},
			});
		},
		async reopenStep({ runId, stepId }: OpenStep) {
			await log.append({
				type: "StepReopened",
				runId,
				stepId,
				payload: { prompt: "go on" },
			});
		},
		async endRun(runId: string, status: "finished" | "failed" | "interrupted") {
			await log.append({
				type: "RunEnded",
				runId,
				payload: { status, reason: null, endReason: "_OTHER" },
			});
		},
		async endStep({ runId, stepId }: OpenStep) {
			await log.append({
				type: "StepEnded",
				runId,
				stepId,
				payload: {
					outcome: "stopped",
					outputs: { outcome: "stopped", note: "", visit: 1 },
					error: null,
				},
			});
		},
		async recorded(): Promise<MeasuredStep[]> {
			const rows = await db
				.select()
				.from(event)
				.where(eq(event.type, "StepEnergyMeasured"))
				.orderBy(asc(event.seq));
			return rows.flatMap((row) => {
				const logged = parseEventRow(row);
				if (logged.type !== "StepEnergyMeasured") return [];
				const { runId, stepId, payload } = logged;
				return runId && stepId ? [{ runId, stepId, ...payload }] : [];
			});
		},
	};
}
