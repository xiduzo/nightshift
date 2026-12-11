import type { Database } from "@nightshift/db";
import { createArtifactStore } from "./artifacts";
import type { EngineOptions } from "./engine-options";
import type { ProjectFlows } from "./flows";
import {
	createRecorders,
	createRunner,
	kindOf,
	type StepShared,
} from "./graph";
import { runOfCopy } from "./log";
import { readMemory } from "./memory";
import { gitAuthorOf, parseCalledFlows, parseRunFlow } from "./read";
import { keptValues } from "./variables";

type RunnerDeps = Parameters<typeof createRunner>[0];

export function wireEngineRunner(deps: {
	db: Database;
	dataDir: string;
	log: StepShared["log"];
	bus: StepShared["bus"];
	placement: StepShared["placement"];
	now(): number;
	minuteMs: number;
	settings: StepShared["settings"];
	leases: StepShared["leases"];
	services: StepShared["services"];
	flows: Pick<ProjectFlows, "keepShapes" | "keepOutputTypes">;
	usage: EngineOptions["usage"];
	signal: AbortSignal;
	holds: NonNullable<RunnerDeps["holds"]>;
	overdueSweepMs: number | undefined;
}) {
	const { db, log: runLog, bus, flows } = deps;
	const artifacts = createArtifactStore(deps.dataDir);
	const shared: StepShared = {
		log: runLog,
		bus,
		recorders: createRecorders({ db, bus, log: runLog }),
		placement: deps.placement,
		now: deps.now,
		minuteMs: deps.minuteMs,
		settings: deps.settings,
		kindOf,
		leases: deps.leases,
		services: deps.services,
		artifacts,
		keptValues: (flow) => keptValues(db, flow),
		remembered: (at) => readMemory(db, at),
		keepShapes: async (flow, node, shapes) => {
			await flows.keepShapes(flow.projectId, flow.flowName, node, shapes);
		},
		keepOutputTypes: async (flow, types) => {
			await flows.keepOutputTypes(flow.projectId, flow.flowName, types);
		},
		gitAuthor: (personId) => gitAuthorOf(db, personId),
		runOfCopy: (projectId, shortId) => runOfCopy(db, projectId, shortId),
		...(deps.usage ? { usage: deps.usage } : {}),
	};
	const runner = createRunner({
		shared,
		db,
		flowOf: parseRunFlow,
		calledFlowsOf: parseCalledFlows,
		signal: deps.signal,
		holds: deps.holds,
		...(deps.overdueSweepMs !== undefined
			? { overdueSweepMs: deps.overdueSweepMs }
			: {}),
	});
	return { artifacts, runner };
}
