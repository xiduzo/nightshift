import type { Schedule, ScheduleIssue } from "@nightshift/flows";
import type { Access } from "../../access";
import type { Actor } from "../../contract";
import type { RunStatus } from "../../run-status";
import { withoutEndedPause } from "../domain/pause-tonight";
import type {
	HeldStart,
	ScheduleHold,
	ScheduleRecord,
} from "../domain/schedule-history";
import type { ScheduleWatch } from "../domain/schedule-watch";
import {
	DELIVERIES_SHOWN,
	latestDeliveries,
	type WebhookDelivery,
	type WebhookRefusals,
} from "../domain/webhook-delivery";
import type {
	Clock,
	ScheduledProjects,
	ScheduledRuns,
	ScheduleLog,
	ScheduleStore,
} from "./ports";

export type ScheduleResult =
	| {
			kind: "fired";
			at: number;
			runId: string;
			runStatus: RunStatus | null;
	  }
	| { kind: "failed"; at: number; error: string }
	| {
			kind: "skipped";
			at: number;
			reason: string;
			runId: string | null;
	  };

export type ScheduleSummary = Schedule & {
	nextAt: number | null;
	last: ScheduleResult | null;
	held: HeldStart | null;
	deliveries: WebhookDelivery[];
	issues: ScheduleIssue[];
};

export type ScheduleList = {
	path: string;
	schedules: ScheduleSummary[];
	issues: ScheduleIssue[];
};

export type ListSchedulesPorts = {
	access: Pick<Access, "openSpace">;
	projects: Pick<ScheduledProjects, "inSpace">;
	store: Pick<ScheduleStore, "list">;
	log: Pick<ScheduleLog, "histories" | "deliveries">;
	runs: Pick<ScheduledRuns, "status" | "holds">;
	clock: Clock;
	watch: Pick<ScheduleWatch, "nextStart">;
	refusals: Pick<WebhookRefusals, "of">;
};

function heldOf(
	holds: readonly ScheduleHold[],
	scheduleId: string,
): HeldStart | null {
	const hold = holds
		.filter((one) => one.scheduleId === scheduleId)
		.sort((a, b) => a.startAt - b.startAt)[0];
	if (!hold) return null;
	const { at, startAt, latest, share } = hold;
	return { at, startAt, latest, share };
}

export type ListSchedules = { spaceId: string; projectId: string };

export const listSchedules =
	(ports: ListSchedulesPorts) =>
	async (actor: Actor, request: ListSchedules): Promise<ScheduleList> => {
		const { access, projects, store, log, runs, clock, watch, refusals } =
			ports;
		const { spaceId, projectId } = request;

		async function resultOf(
			record: ScheduleRecord | null,
		): Promise<ScheduleResult | null> {
			if (!record) return null;
			if (record.kind !== "fired") return record;
			return { ...record, runStatus: await runs.status(record.runId) };
		}

		await access.openSpace(actor, { spaceId });
		await projects.inSpace(projectId, spaceId);
		const loaded = await store.list(projectId);
		const histories = await log.histories();
		const holds = await runs.holds(projectId).catch(() => []);
		const at = clock();
		const schedules: ScheduleSummary[] = [];
		for (const stored of loaded.schedules) {
			const schedule = withoutEndedPause(stored, at);
			const history = histories.of(projectId, schedule.id);
			schedules.push({
				...schedule,
				nextAt: watch.nextStart(projectId, schedule, at, history),
				last: await resultOf(history?.last ?? null),
				held: heldOf(holds, schedule.id),
				deliveries: schedule.webhook
					? latestDeliveries(
							await log.deliveries(projectId, schedule.id, DELIVERIES_SHOWN),
							refusals.of(projectId, schedule.id),
						)
					: [],
				issues: loaded.issues.filter(
					(issue) => issue.scheduleId === schedule.id,
				),
			});
		}
		return {
			path: loaded.path,
			schedules,
			issues: loaded.issues.filter((issue) => issue.scheduleId === undefined),
		};
	};
