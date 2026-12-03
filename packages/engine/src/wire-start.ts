import type { Database } from "@nightshift/db";
import type { Access } from "./access";
import {
	type DeviceDirectory,
	HostUnreachableError,
	NIGHT_SHIFT,
	type Relay,
	type StartRunInput,
} from "./contract";
import { addressKey } from "./device";
import { capabilitiesFor, kindOf, unfit } from "./graph";
import type { RunLog, RunTrigger } from "./log";
import type { Projects } from "./projects";
import type { RunSummary } from "./read";
import {
	type HeldStarts,
	type PlacementPort,
	wireHeld,
	wirePlacement,
	wireStart,
	type wireWalk,
} from "./runs";

type StartDeps = Parameters<typeof wireStart>[0];

export const { planNodes } = wirePlacement({
	fit: {
		capabilitiesFor,
		unfit,
		works: (node) => kindOf(node).works(node),
		profilesOn: async (device, ids) =>
			(await device.capabilities({ profiles: ids })).profiles,
		addressesOn: (device, checks) =>
			device.capabilities({ addresses: checks }).then((has) => has.addresses),
		addressKey,
	},
});

export function wireEngineStart(deps: {
	ready: Promise<unknown>;
	db: Database;
	log: RunLog;
	now(): number;
	projects: Pick<Projects, "find">;
	devices: Pick<PlacementPort, "plan" | "placements" | "devicesFor">;
	hosts?: Relay;
	directory: Pick<DeviceDirectory, "hostedElsewhere" | "hostOf">;
	selfName: string;
	memberName: StartDeps["starters"]["memberName"];
	listRuns: StartDeps["hosts"]["listRuns"];
	access: Pick<Access, "openSpace">;
	walk: Pick<ReturnType<typeof wireWalk>, "turns" | "facts" | "holds">;
	hours: StartDeps["hours"];
	pick: Parameters<typeof wireHeld>[0]["hours"]["pick"];
	forecastHours: Parameters<typeof wireHeld>[0]["hours"]["hours"];
}) {
	const { db, log, now, hosts } = deps;
	const relay = hosts ? { relay: hosts } : {};

	const start = wireStart({
		planner: { db, devices: deps.devices },
		keeper: { directory: deps.directory, ...relay },
		hosts: { db, log, ...relay, now, listRuns: deps.listRuns },
		runs: { db, log },
		starters: { db, log, selfName: deps.selfName, memberName: deps.memberName },
		projects: deps.projects,
		openSpace: deps.access.openSpace,
		turns: deps.walk.turns,
		facts: deps.walk.facts,
		holds: deps.walk.holds,
		hours: deps.hours,
		now,
	});

	const places = {
		...start,
		startForSchedule: async (
			input: StartRunInput,
			trigger: RunTrigger,
		): Promise<RunSummary> => {
			await deps.ready;
			return start.startScheduledRun({ input, trigger });
		},
	};

	const held: HeldStarts = wireHeld({
		db,
		log,
		openSpace: deps.access.openSpace,
		hours: { pick: deps.pick, hours: deps.forecastHours },
		runs: { start: start.startRun },
		scheduled: { start: places.startForSchedule },
		place: { walkerId: () => deps.walk.facts.walkerId() },
		host: {
			hostedElsewhere: (spaceId) => deps.directory.hostedElsewhere(spaceId),
			list: (input) => (hosts ? hosts.heldStarts(input) : Promise.resolve([])),
			startNow: (input) => {
				if (!hosts) throw new HostUnreachableError();
				return hosts.startHeldNow(input);
			},
			cancel: (input) => {
				if (!hosts) throw new HostUnreachableError();
				return hosts.cancelHeld(input);
			},
		},
		now,
	});

	return {
		places: {
			...places,
			holdForSchedule: async (
				input: StartRunInput,
				trigger: {
					kind: "schedule" | "webhook";
					scheduleId: string;
					at: number;
				},
				latest: number,
			) =>
				held.holdScheduled({
					spaceId: (await deps.projects.find(input.projectId)).spaceId,
					input,
					trigger,
					latest,
				}),
			holdsOfSchedules: async (projectId: string) => {
				const { spaceId } = await deps.projects.find(projectId);
				const list = await held.list(NIGHT_SHIFT, { spaceId, projectId });
				return list.flatMap(
					({ holdId, scheduleId, at, startAt, latest, share }) =>
						scheduleId === null
							? []
							: [{ holdId, scheduleId, at, startAt, latest, share }],
				);
			},
			cancelScheduleHold: async (projectId: string, holdId: string) => {
				const { spaceId } = await deps.projects.find(projectId);
				await held.cancel(NIGHT_SHIFT, { spaceId, holdId });
			},
		},
		heldTicker: held.ticker,
		runs: {
			start: start.startRun,
			hold: held.hold,
			listHeld: held.list,
			previewHold: held.preview,
			startHeldNow: held.startNow,
			cancelHeld: held.cancel,
		},
	};
}
