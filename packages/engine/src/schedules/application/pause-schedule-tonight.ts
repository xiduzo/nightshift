import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../access";
import type { Actor } from "../../contract";
import {
	pausedTonight,
	type SchedulePause,
	withoutPause,
} from "../domain/pause-tonight";
import { scheduleOf, withSchedule } from "../domain/saved-schedules";
import type { ScheduleWatch } from "../domain/schedule-watch";
import type {
	Clock,
	ScheduledProjects,
	ScheduleLog,
	ScheduleNotices,
	ScheduleStore,
} from "./ports";

const STOPS_RUNS: Permissions = { run: ["stop"] };

export type PauseScheduleTonightPorts = {
	access: Pick<Access, "openSpace">;
	projects: Pick<ScheduledProjects, "inSpace">;
	store: Pick<ScheduleStore, "list" | "save">;
	log: Pick<ScheduleLog, "histories">;
	clock: Clock;
	watch: Pick<ScheduleWatch, "nextStart">;
	notices: Pick<ScheduleNotices, "changed">;
};

export type PauseScheduleTonight = {
	spaceId: string;
	projectId: string;
	scheduleId: string;
};

export const pauseScheduleTonight =
	(ports: PauseScheduleTonightPorts) =>
	async (
		actor: Actor,
		request: PauseScheduleTonight,
	): Promise<SchedulePause> => {
		const { access, projects, store, log, clock, watch, notices } = ports;
		const { spaceId, projectId, scheduleId } = request;

		await access.openSpace(actor, { spaceId, need: STOPS_RUNS });
		await projects.inSpace(projectId, spaceId);
		const { schedules } = await store.list(projectId, { validate: false });
		const schedule = scheduleOf(schedules, scheduleId);
		const at = clock();
		const histories = await log.histories();
		const next = watch.nextStart(
			projectId,
			withoutPause(schedule),
			at,
			histories.of(projectId, schedule.id),
		);
		const paused = pausedTonight(schedule, next);
		await store.save(projectId, withSchedule(schedules, paused));

		const saved = clock();
		const after = await log.histories();
		const pause = {
			pausedUntil: paused.pausedUntil ?? null,
			nextAt: watch.nextStart(
				projectId,
				paused,
				saved,
				after.of(projectId, paused.id),
			),
		};
		await notices.changed(spaceId, projectId);
		return pause;
	};
