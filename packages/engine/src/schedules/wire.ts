import { randomBytes } from "node:crypto";
import type { Access } from "../access";
import type { UsageNotes } from "../usage";
import {
	createScheduleTicker,
	DEFAULT_SCHEDULE_TICK_MS,
	type ScheduleTicker,
} from "./adapters/in/schedule-ticker";
import {
	type DrizzleScheduleLogDeps,
	drizzleScheduleLog,
} from "./adapters/out/drizzle-schedule-log";
import {
	type FlowDocumentScheduleStoreDeps,
	flowDocumentScheduleStore,
} from "./adapters/out/flow-document-schedule-store";
import { fireDueSchedules } from "./application/fire-due-schedules";
import { listSchedules } from "./application/list-schedules";
import { pauseScheduleTonight } from "./application/pause-schedule-tonight";
import type {
	Clock,
	PausedHere,
	PullRequestScorer,
	ScheduledProjects,
	ScheduledRuns,
	ScheduleNotices,
	ScheduleOffers,
	ScheduleSwitch,
	WebhookSecrets,
} from "./application/ports";
import { previewCron } from "./application/preview-cron";
import { readSchedules } from "./application/read-schedules";
import { receiveWebhook } from "./application/receive-webhook";
import { resumeScheduleTonight } from "./application/resume-schedule-tonight";
import { runScheduleNow } from "./application/run-schedule-now";
import { saveSchedules } from "./application/save-schedules";
import { createScheduleWatch } from "./domain/schedule-watch";
import { createWebhookRefusals } from "./domain/webhook-delivery";

export type SchedulesDeps = {
	log: DrizzleScheduleLogDeps;
	flows: FlowDocumentScheduleStoreDeps;
	pausedHere?: PausedHere;
	clock: Clock;
	tickMs?: number;
	access: Pick<Access, "openSpace">;
	runs: ScheduledRuns;
	projects: ScheduledProjects;
	offers: ScheduleOffers;
	scorer: PullRequestScorer;
	secrets: WebhookSecrets;
	switch: ScheduleSwitch;
	notices: ScheduleNotices;
	usage?: UsageNotes;
};

export type Schedules = {
	list: ReturnType<typeof listSchedules>;
	read: ReturnType<typeof readSchedules>;
	save: ReturnType<typeof saveSchedules>;
	pauseTonight: ReturnType<typeof pauseScheduleTonight>;
	resumeTonight: ReturnType<typeof resumeScheduleTonight>;
	runNow: ReturnType<typeof runScheduleNow>;
	previewCron: ReturnType<typeof previewCron>;
	receiveWebhook: ReturnType<typeof receiveWebhook>;
	ticker: ScheduleTicker;
};

export function wireSchedules(deps: SchedulesDeps): Schedules {
	const ports = {
		clock: deps.clock,
		access: deps.access,
		runs: deps.runs,
		projects: deps.projects,
		offers: deps.offers,
		scorer: deps.scorer,
		secrets: deps.secrets,
		switch: deps.switch,
		notices: deps.notices,
		...(deps.usage ? { usage: deps.usage } : {}),
		store: flowDocumentScheduleStore(deps.flows, deps.pausedHere),
		log: drizzleScheduleLog(deps.log),
		watch: createScheduleWatch(deps.clock()),
		refusals: createWebhookRefusals(),
		noSecret: randomBytes(32).toString("hex"),
	};
	return {
		list: listSchedules(ports),
		read: readSchedules(ports),
		save: saveSchedules(ports),
		pauseTonight: pauseScheduleTonight(ports),
		resumeTonight: resumeScheduleTonight(ports),
		runNow: runScheduleNow(ports),
		previewCron: previewCron(ports),
		receiveWebhook: receiveWebhook(ports),
		ticker: createScheduleTicker({
			tickMs: deps.tickMs ?? DEFAULT_SCHEDULE_TICK_MS,
			clock: deps.clock,
			timer: (ring, ms) => {
				const timer = setTimeout(ring, ms);
				timer.unref();
				return () => clearTimeout(timer);
			},
			fire: fireDueSchedules(ports),
		}),
	};
}
