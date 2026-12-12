import { randomUUID } from "node:crypto";
import type { Access } from "../../access";
import { kindOf, resolveInputs } from "../../graph";
import { runDueAt } from "../../log";
import type { Projects } from "../../projects";
import { parseRunFlow } from "../../read";
import type { StartHolds, wireWalk } from "../walk";
import {
	type DirectorySpaceKeeperDeps,
	directorySpaceKeeper,
} from "./adapters/out/directory-space-keeper";
import { type LogNewRunsDeps, logNewRuns } from "./adapters/out/log-new-runs";
import {
	type PlacementRunPlannerDeps,
	placementRunPlanner,
} from "./adapters/out/placement-run-planner";
import {
	type ReadStartersDeps,
	readStarters,
} from "./adapters/out/read-starters";
import {
	type RelayHostStartsDeps,
	relayHostStarts,
} from "./adapters/out/relay-host-starts";
import { listDevices } from "./application/list-devices";
import { listPlacements } from "./application/list-placements";
import type { HourFacts, StepRecords } from "./application/ports";
import { previewRunAgain } from "./application/preview-run-again";
import { startRun } from "./application/start-run";
import { startRunAgain } from "./application/start-run-again";
import { startRunHere } from "./application/start-run-here";
import { startRunOnHost } from "./application/start-run-on-host";
import { startScheduledRun } from "./application/start-scheduled-run";
import type { Works } from "./domain/service-devices";
import { START_DEADLINE_MS } from "./domain/start-deadline";

type Walk = ReturnType<typeof wireWalk>;

export type StartDeps = {
	planner: PlacementRunPlannerDeps;
	keeper: DirectorySpaceKeeperDeps;
	hosts: RelayHostStartsDeps;
	runs: LogNewRunsDeps;
	starters: ReadStartersDeps;
	projects: Pick<Projects, "find">;
	openSpace: Access["openSpace"];
	openRun: Access["openRun"];
	records: StepRecords;
	turns: Pick<Walk["turns"], "take">;
	facts: Pick<Walk["facts"], "append" | "walkerId" | "state">;
	holds: Pick<StartHolds, "start">;
	hours: HourFacts;
	now(): number;
};

export type Start = {
	startRun: ReturnType<typeof startRun>;
	startScheduledRun: ReturnType<typeof startScheduledRun>;
	startRunAgain: ReturnType<typeof startRunAgain>;
	previewRunAgain: ReturnType<typeof previewRunAgain>;
	listPlacements: ReturnType<typeof listPlacements>;
	listDevices: ReturnType<typeof listDevices>;
};

export function wireStart(deps: StartDeps): Start {
	const planner = placementRunPlanner(deps.planner);
	const keeper = directorySpaceKeeper(deps.keeper);
	const runs = logNewRuns(deps.runs);
	const works: Works = (node) => kindOf(node).works(node);
	const newRunId = () => randomUUID();
	const here = startRunHere({
		projects: deps.projects,
		planner,
		runs,
		starters: readStarters(deps.starters),
		turns: deps.turns,
		facts: deps.facts,
		holds: deps.holds,
		hours: deps.hours,
		now: deps.now,
		newRunId,
		deadlineMs: START_DEADLINE_MS,
		rules: {
			works,
			resolveInputs,
			dueAt: runDueAt,
		},
	});
	const onHost = startRunOnHost({ runs, hosts: relayHostStarts(deps.hosts) });
	const placing = {
		projects: deps.projects,
		keeper,
		facts: deps.facts,
		here,
		onHost,
	};
	return {
		startRun: startRun({ ...placing, openSpace: deps.openSpace }),
		startScheduledRun: startScheduledRun(placing),
		startRunAgain: startRunAgain({
			openRun: deps.openRun,
			facts: deps.facts,
			records: deps.records,
			here,
			rules: { works, flowOf: parseRunFlow },
		}),
		previewRunAgain: previewRunAgain({
			openRun: deps.openRun,
			facts: deps.facts,
			projects: deps.projects,
			planner,
			records: deps.records,
			newRunId,
			rules: { works, flowOf: parseRunFlow, resolveInputs },
		}),
		listPlacements: listPlacements({ planner, openSpace: deps.openSpace }),
		listDevices: listDevices({ planner, openSpace: deps.openSpace }),
	};
}
