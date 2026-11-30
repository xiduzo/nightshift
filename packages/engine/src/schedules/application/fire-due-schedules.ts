import type { Schedule } from "@nightshift/flows";
import { Refusal, wordsFor } from "@nightshift/refusal";
import type { UsageMoment, UsageNotes } from "../../usage";
import { openRunOf, openRunSkipWords } from "../domain/open-run";
import type { ScheduleHistory } from "../domain/schedule-history";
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
	log: Pick<ScheduleLog, "histories" | "fired" | "skipped">;
	switch: Pick<ScheduleSwitch, "on">;
	clock: Clock;
	projects: Pick<ScheduledProjects, "all" | "firesHere">;
	store: Pick<ScheduleStore, "list">;
	runs: Pick<ScheduledRuns, "start" | "status">;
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

			let runId: string | null = null;
			let error: string | null = null;
			try {
				const run = await runs.start(
					scheduledStart(projectId, schedule, schedule.flow, at),
					{ kind: "schedule", scheduleId: schedule.id, at: due },
				);
				runId = run.id;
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
				if (cron === null || !(await projects.firesHere(projectId))) {
					watch.unwatch(projectId, schedule.id);
					continue;
				}
				watch.watch(projectId, schedule.id, at);
				await consider(
					projectId,
					cron,
					at,
					histories.of(projectId, schedule.id),
				);
			}
		}
	};
