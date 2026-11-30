import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../access";
import type { Actor } from "../../contract";
import { type SchedulePause, withoutPause } from "../domain/pause-tonight";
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

export type ResumeScheduleTonightPorts = {
	access: Pick<Access, "openSpace">;
	projects: Pick<ScheduledProjects, "inSpace">;
	store: Pick<ScheduleStore, "list" | "save">;
	log: Pick<ScheduleLog, "histories">;
	clock: Clock;
	watch: Pick<ScheduleWatch, "nextStart">;
	notices: Pick<ScheduleNotices, "changed">;
};

export type ResumeScheduleTonight = {
	spaceId: string;
	projectId: string;
	scheduleId: string;
};

export const resumeScheduleTonight =
	(ports: ResumeScheduleTonightPorts) =>
	async (
		actor: Actor,
		request: ResumeScheduleTonight,
	): Promise<SchedulePause> => {
		const { access, projects, store, log, clock, watch, notices } = ports;
		const { spaceId, projectId, scheduleId } = request;

		await access.openSpace(actor, { spaceId, need: STOPS_RUNS });
		await projects.inSpace(projectId, spaceId);
		const { schedules } = await store.list(projectId, { validate: false });
		const resumed = withoutPause(scheduleOf(schedules, scheduleId));
		await store.save(projectId, withSchedule(schedules, resumed));

		const saved = clock();
		const histories = await log.histories();
		const pause = {
			pausedUntil: resumed.pausedUntil ?? null,
			nextAt: watch.nextStart(
				projectId,
				resumed,
				saved,
				histories.of(projectId, resumed.id),
			),
		};
		await notices.changed(spaceId, projectId);
		return pause;
	};
