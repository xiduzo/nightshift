import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../access";
import { type Actor, personOf } from "../../contract";
import type { RunSummary } from "../../read";
import { openRunOf, openRunRefusalWords } from "../domain/open-run";
import { scheduleOf } from "../domain/saved-schedules";
import { scheduledStart } from "../domain/scheduled-start";
import type {
	Clock,
	ScheduledProjects,
	ScheduledRuns,
	ScheduleLog,
	ScheduleStore,
} from "./ports";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type RunScheduleNowPorts = {
	access: Pick<Access, "openSpace">;
	projects: Pick<ScheduledProjects, "inSpace">;
	runs: Pick<ScheduledRuns, "shownTo" | "status" | "start" | "cancelHold">;
	store: Pick<ScheduleStore, "list">;
	log: Pick<ScheduleLog, "histories" | "fired">;
	clock: Clock;
};

export type RunScheduleNow = {
	spaceId: string;
	projectId: string;
	scheduleId: string;
};

export const runScheduleNow =
	(ports: RunScheduleNowPorts) =>
	async (actor: Actor, request: RunScheduleNow): Promise<RunSummary> => {
		const { access, projects, runs, store, log, clock } = ports;
		const { spaceId, projectId, scheduleId } = request;

		await access.openSpace(actor, { spaceId, need: STARTS_RUNS });
		await projects.inSpace(projectId, spaceId);
		const shown = await runs.shownTo(spaceId, actor);
		const { schedules } = await store.list(projectId, { validate: false });
		const schedule = scheduleOf(schedules, scheduleId);
		const { flow } = schedule;
		if (flow === undefined) {
			throw new Refusal("invalid", "This schedule starts no flow.");
		}
		const histories = await log.histories();
		const history = histories.of(projectId, schedule.id);
		if (history?.held) {
			await runs.cancelHold(projectId, history.held.holdId).catch(() => {});
		}
		const open = await openRunOf(history, runs.status);
		if (open) throw new Refusal("conflict", openRunRefusalWords(open));

		const at = clock();
		const run = await runs.start(
			scheduledStart(projectId, schedule, flow, at, {
				startedBy: personOf(actor) ?? undefined,
			}),
			{ kind: "schedule", scheduleId: schedule.id, at },
		);
		await log.fired({
			projectId,
			scheduleId: schedule.id,
			at,
			runId: run.id,
			error: null,
		});
		return shown(run);
	};
