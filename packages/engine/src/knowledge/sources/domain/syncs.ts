import {
	type Flow,
	type KnowledgeSource,
	knowledgeKitsOf,
	REVIEW_LEARNINGS_KIT,
	type Schedule,
	scheduleSchema,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { RunStatus } from "../../../run-status";
import { type FlowMap, isSourceSchedule, sourceOf } from "./source-flows";

export type SourceRun = {
	id: string;
	status: RunStatus;
	flowName: string | null;
	createdAt: number;
	endedAt: number | null;
};

export const LAST_RUNS = 200;

export const NAMES_WAIT_MS = 2_000;

export type KnowledgeSync = {
	flow: string;
	kits: string[];
	source: KnowledgeSource | null;
	computer: { name: string; here: boolean } | null;
	schedule: { cron: string; enabled: boolean; device?: string } | null;
	lastRun: { id: string; status: RunStatus; at: number } | null;
	health: SyncHealth;
};

type SyncHealth = "failed" | "stale" | null;

const STALE_AFTER_MS = 7 * 24 * 60 * 60_000;

function syncHealth(
	lastRun: Pick<NonNullable<KnowledgeSync["lastRun"]>, "status" | "at"> | null,
	now: number,
): SyncHealth {
	if (lastRun === null) return null;
	switch (lastRun.status) {
		case "running":
		case "waiting":
		case "sleeping":
			return null;
		case "finished":
		case "stopped":
			return now - lastRun.at > STALE_AFTER_MS ? "stale" : null;
		default:
			return "failed";
	}
}

export type SourcePermissions = {
	save: boolean;
	remove: boolean;
	startRuns: boolean;
	schedules: boolean;
};

export type SourceActions = {
	sync: boolean;
	edit: boolean;
	remove: boolean;
	removeFiles: boolean;
};

export function sourceActions(
	sync: Pick<KnowledgeSync, "source" | "schedule">,
	can: SourcePermissions,
): SourceActions {
	const made = sync.source !== null;
	return {
		sync: can.startRuns,
		edit: made && can.save,
		remove: made && can.remove && (sync.schedule === null || can.schedules),
		removeFiles: can.startRuns,
	};
}

export type SourceRights = {
	schedules: boolean;
};

const ANOTHER_COMPUTER = "another computer";

export const OWNER_ONLY =
	"Only the owner of this computer can change its schedules. Save it without Keep it up to date, or ask the owner.";

export async function savedSchedules(
	list: () => Promise<{ schedules: readonly unknown[] }>,
): Promise<Schedule[]> {
	try {
		const listed = await list();
		return listed.schedules.map((schedule) => scheduleSchema.parse(schedule));
	} catch (error) {
		if (error instanceof Refusal) return [];
		throw error;
	}
}

export function sourceNamed(flows: FlowMap, name: string) {
	const flow = flows[name];
	const source = flow ? sourceOf(flow) : null;
	if (!flow || !source) {
		throw new Refusal(
			"not-found",
			"This project has no such source. It may have been removed.",
		);
	}
	return { flows, flow, source };
}

function deviceOf(parsed: Flow | null) {
	const source = parsed ? sourceOf(parsed) : null;
	const node = parsed?.nodes[0];
	return source && node?.type === "call" ? node.device : undefined;
}

export function namesOthers(flows: FlowMap, here: string): boolean {
	return Object.values(flows).some((flow) => {
		const id = flow ? deviceOf(flow) : undefined;
		return id !== undefined && id !== here;
	});
}

export function fillingFlowsOf<Run extends SourceRun>(input: {
	flows: FlowMap;
	schedules: readonly Schedule[];
	runs: readonly Run[];
	names: ReadonlyMap<string, string>;
	here: string;
	now: number;
}): { syncs: KnowledgeSync[]; reviews: string[] } {
	const { schedules, runs, names, here, now } = input;
	const used = Object.entries(input.flows)
		.map(([flow, parsed]) => ({
			flow,
			parsed,
			kits: parsed ? knowledgeKitsOf(parsed) : [],
		}))
		.sort((a, b) => a.flow.localeCompare(b.flow));
	const syncs = used.flatMap(({ flow, parsed, kits }): KnowledgeSync[] => {
		const fills = kits.filter((kit) => kit !== REVIEW_LEARNINGS_KIT);
		if (fills.length === 0) return [];
		const schedule = schedules.find((item) => isSourceSchedule(item, flow));
		const last = runs.find((run) => run.flowName === flow);
		const lastRun = last
			? {
					id: last.id,
					status: last.status,
					at: last.endedAt ?? last.createdAt,
				}
			: null;
		const deviceId = deviceOf(parsed);
		return [
			{
				flow,
				kits: fills,
				source: parsed ? sourceOf(parsed) : null,
				computer:
					deviceId === undefined
						? null
						: {
								name: names.get(deviceId) ?? ANOTHER_COMPUTER,
								here: deviceId === here,
							},
				schedule: schedule?.cron
					? {
							cron: schedule.cron,
							enabled: schedule.enabled,
						}
					: null,
				lastRun,
				health: syncHealth(lastRun, now),
			},
		];
	});
	return {
		syncs,
		reviews: used
			.filter(({ kits }) => kits.includes(REVIEW_LEARNINGS_KIT))
			.map(({ flow }) => flow),
	};
}
