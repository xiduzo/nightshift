import { latestCronTime, type Schedule } from "@nightshift/flows";
import { Refusal, wordsFor } from "@nightshift/refusal";
import type { UsageMoment, UsageNotes } from "../../usage";
import {
	HELD_GONE,
	HELD_REASON,
	HELD_REMOVED,
	waitEnd,
} from "../domain/held-start";
import { openRunOf, openRunSkipWords } from "../domain/open-run";
import type { HoldRef, ScheduleHistory } from "../domain/schedule-history";
import {
	type CronSchedule,
	cronScheduleOf,
	type ScheduleWatch,
} from "../domain/schedule-watch";
import { scheduledStart } from "../domain/scheduled-start";
import type {
	Clock,
	ScheduledProjects,
	ScheduledRuns,
	ScheduleLog,
	ScheduleNotices,
	ScheduleStore,
	ScheduleSwitch,
} from "./ports";

type SkipCode = Extract<UsageMoment, { kind: "schedule-skipped" }>["reason"];

export type FireDueSchedulesPorts = {
	log: Pick<ScheduleLog, "histories" | "fired" | "skipped" | "held">;
	switch: Pick<ScheduleSwitch, "on">;
	clock: Clock;
	projects: Pick<ScheduledProjects, "all" | "firesHere">;
	store: Pick<ScheduleStore, "list">;
	runs: Pick<
		ScheduledRuns,
		"start" | "status" | "hold" | "holds" | "cancelHold"
	>;
	notices: Pick<ScheduleNotices, "missed">;
	usage?: UsageNotes;
	watch: ScheduleWatch;
};

export type FireDueSchedules = {
	held(): boolean;
	stopped(): boolean;
};

export const fireDueSchedules =
	(ports: FireDueSchedulesPorts) =>
	async (request: FireDueSchedules): Promise<void> => {
		const { log, clock, projects, store, runs, notices, usage, watch } = ports;

		async function skip(
			projectId: string,
			scheduleId: string,
			at: number,
			why: SkipCode,
			reason: string,
			runId: string | null = null,
		): Promise<void> {
			await log.skipped({ projectId, scheduleId, at, reason, runId });
			usage?.note({ kind: "schedule-skipped", reason: why });
		}

		async function consider(
			projectId: string,
			schedule: CronSchedule,
			at: number,
			history: ScheduleHistory | undefined,
		): Promise<void> {
			const decision = watch.decide(projectId, schedule, at, history);
			if (decision.kind === "none") return;
			const { due } = decision;
			if (decision.kind === "missed") {
				await skip(projectId, schedule.id, due, decision.kind, decision.reason);
				try {
					notices.missed(decision.missed);
				} catch (error) {
					console.error(
						`[schedules] ${schedule.id}: telling of a miss failed`,
						error,
					);
				}
				return;
			}

			if (decision.kind === "paused") {
				await skip(projectId, schedule.id, due, decision.kind, decision.reason);
				return;
			}

			const open = await openRunOf(history, runs.status);
			if (open) {
				await skip(
					projectId,
					schedule.id,
					due,
					"still_open",
					openRunSkipWords(open),
					open.runId,
				);
				return;
			}

			await fire(projectId, schedule, due, at, waitEnd(schedule, due));
		}

		async function fire(
			projectId: string,
			schedule: CronSchedule,
			due: number,
			at: number,
			until: number | null = null,
		): Promise<void> {
			let runId: string | null = null;
			let error: string | null = null;
			try {
				const input = scheduledStart(projectId, schedule, schedule.flow, at);
				const trigger = {
					kind: "schedule",
					scheduleId: schedule.id,
					at: due,
				} as const;
				if (until !== null && until > at) {
					const started = await runs.hold(input, trigger, until);
					if ("holdId" in started) {
						await log.held({
							projectId,
							scheduleId: schedule.id,
							at: due,
							holdId: started.holdId,
						});
						return;
					}
					runId = started.runId;
				} else {
					runId = (await runs.start(input, trigger)).id;
				}
			} catch (cause) {
				if (!(cause instanceof Refusal)) {
					console.error(
						`[schedules] ${schedule.id} did not start a run`,
						cause,
					);
				}
				error = wordsFor(cause);
			}
			await log.fired({
				projectId,
				scheduleId: schedule.id,
				at: due,
				runId,
				error,
			});
			if (runId) usage?.note({ kind: "schedule-fired" });
		}

		async function release(
			projectId: string,
			schedule: CronSchedule,
			held: HoldRef,
			at: number,
			history: ScheduleHistory,
		): Promise<void> {
			const due = latestCronTime(schedule.cron, at, schedule.timeZone);
			if (due !== null && due > history.lastAt) {
				await skip(projectId, schedule.id, due, "still_open", HELD_REASON);
			}
			const open = await runs.holds(projectId);
			if (open.some((hold) => hold.holdId === held.holdId)) return;
			await skip(projectId, schedule.id, held.at, "paused", HELD_REMOVED);
		}

		const histories = await log.histories();
		if (request.held()) return;
		if (!ports.switch.on()) {
			watch.switchedOff();
			return;
		}
		const at = clock();
		watch.switchedOn(at);
		for (const { id: projectId } of await projects.all()) {
			if (request.stopped() || request.held()) return;
			let schedules: Schedule[];
			try {
				({ schedules } = await store.list(projectId, { validate: false }));
			} catch {
				continue;
			}
			const seen = new Set<string>();
			for (const schedule of schedules) {
				if (request.stopped() || request.held()) return;
				if (seen.has(schedule.id)) continue;
				seen.add(schedule.id);
				const cron = cronScheduleOf(schedule);
				const history = histories.of(projectId, schedule.id);
				if (cron === null || !(await projects.firesHere(projectId))) {
					watch.unwatch(projectId, schedule.id);
					if (history?.held && cron === null) {
						await runs
							.cancelHold(projectId, history.held.holdId)
							.catch(() => {});
						await skip(
							projectId,
							schedule.id,
							history.held.at,
							"paused",
							HELD_GONE,
						);
					}
					continue;
				}
				watch.watch(projectId, schedule.id, at);
				if (history?.held) {
					await release(projectId, cron, history.held, at, history);
					continue;
				}
				await consider(projectId, cron, at, history);
			}
		}
	};
