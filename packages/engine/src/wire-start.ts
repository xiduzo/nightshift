import type { Database } from "@nightshift/db";
import type { Access } from "./access";
import type { ArtifactStore } from "./artifacts";
import type { DeviceDirectory, Relay, StartRunInput } from "./contract";
import { addressKey } from "./device";
import { capabilitiesFor, kindOf, unfit } from "./graph";
import { firstWorktreeTree, type RunLog, type RunTrigger } from "./log";
import type { Projects } from "./projects";
import type { RunSummary } from "./read";
import {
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
	runSummary: StartDeps["hosts"]["runSummary"];
	access: Pick<Access, "openSpace" | "openRun">;
	artifacts: Pick<ArtifactStore, "list">;
	walk: Pick<ReturnType<typeof wireWalk>, "turns" | "facts" | "holds">;
	hours: StartDeps["hours"];
	startHours: Parameters<typeof wireHeld>[0]["hours"];
}) {
	const { db, log, now, hosts } = deps;
	const relay = hosts ? { relay: hosts } : {};

	const start = wireStart({
		planner: { db, devices: deps.devices },
		keeper: { directory: deps.directory, ...relay },
		hosts: { db, log, ...relay, now, runSummary: deps.runSummary },
		runs: { db, log },
		starters: { db, log, selfName: deps.selfName, memberName: deps.memberName },
		projects: deps.projects,
		openSpace: deps.access.openSpace,
		openRun: deps.access.openRun,
		records: {
			copyStart: ({ runId, stepId, transcriptPath }) =>
				firstWorktreeTree(
					log.files(runId).transcriptToRead(stepId, transcriptPath),
				),
			answerSteps: async (runId) =>
				(await deps.artifacts.list(runId))
					.filter((artifact) => artifact.from === "answer")
					.map((artifact) => artifact.stepId),
		},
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

	const held = wireHeld({
		db,
		log,
		openSpace: deps.access.openSpace,
		hours: deps.startHours,
		runs: { start: start.startRun },
		scheduled: { start: places.startForSchedule },
		place: { walkerId: () => deps.walk.facts.walkerId() },
		directory: deps.directory,
		...relay,
		projects: deps.projects,
		now,
	});

	return {
		places,
		scheduleHolds: held.schedules,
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
