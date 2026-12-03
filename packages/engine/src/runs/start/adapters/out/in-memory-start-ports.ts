import type { Flow, FlowNode } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { inMemoryAccess } from "../../../../access/adapters/out/in-memory-access";
import type { Device, RunRef, Worktree } from "../../../../device";
import type { Intent, Taken } from "../../../../graph";
import type { RunTrigger } from "../../../../log";
import type { ListedProject } from "../../../../projects";
import { PROJECT_NOT_FOUND } from "../../../../projects/keep";
import type { PlacedDevice, PlannedRun } from "../../..";
import { inMemoryRunFacts } from "../../../walk/adapters/out/in-memory-run-facts";
import { createStartHolds } from "../../../walk/domain/start-holds";
import type { StartRunHerePorts } from "../../application/start-run-here";
import type { Works } from "../../domain/service-devices";
import { inMemoryHostStarts } from "./in-memory-host-starts";
import { inMemoryHourFacts } from "./in-memory-hour-facts";
import { inMemoryNewRuns } from "./in-memory-new-runs";
import { inMemoryRunPlanner } from "./in-memory-run-planner";
import { inMemorySpaceKeeper } from "./in-memory-space-keeper";
import { inMemoryStarters } from "./in-memory-starters";

export const HERE = "this-computer";

export const CAP_FULL =
	"Night Shift runs as many runs as it may. Try again later.";

export function inMemoryStartTurns() {
	let full = false;
	const twin = {
		taken: [] as string[],
		prepared: [] as unknown[],
		settled: 0,
		fill() {
			full = true;
		},
		async take(runId: string, intent: Intent): Promise<Taken> {
			if (intent.kind !== "start") {
				throw new Error("The twin of the start's Turn takes starts only.");
			}
			if (full) throw new Refusal("conflict", CAP_FULL);
			twin.taken.push(runId);
			try {
				twin.prepared.push(await intent.prepare());
			} finally {
				twin.settled++;
			}
			return { kind: "driving" };
		},
	};
	return twin;
}

export function inMemoryProjects() {
	const projects = new Map<string, ListedProject>();
	return {
		add(project: { id: string; spaceId: string; folder?: boolean }) {
			const folder = project.folder ?? true;
			projects.set(project.id, {
				id: project.id,
				spaceId: project.spaceId,
				name: project.id,
				folder,
				repoPath: folder ? `/projects/${project.id}` : null,
			} as unknown as ListedProject);
		},
		async find(projectId: string, spaceId?: string) {
			const found = projects.get(projectId);
			if (!found || (spaceId !== undefined && found.spaceId !== spaceId)) {
				throw new Refusal("not-found", PROJECT_NOT_FOUND);
			}
			return found;
		},
	};
}

export function fakeDevice(id = HERE, name = "This computer") {
	const made: RunRef[] = [];
	let warning: string | undefined;
	const device = {
		id,
		name,
		made,
		warn(words: string) {
			warning = words;
		},
		async worktree(run: RunRef): Promise<Worktree> {
			made.push(run);
			const short = run.id.slice(0, 8);
			return {
				worktreePath: `/worktrees/${short}`,
				branch: `nightshift/${short}`,
				baseRef: run.baseRef ?? "main",
				...(warning ? { warning } : {}),
			};
		},
		async runFolder(run: RunRef) {
			made.push(run);
			return {
				worktreePath: `/run-folders/${run.id.slice(0, 8)}`,
				branch: "",
				baseRef: "",
				made: true,
			};
		},
	};
	return device;
}

export type FakeDevice = ReturnType<typeof fakeDevice>;

export const works: Works = (node: FlowNode) =>
	node.type === "agent" || node.type === "command" || node.type === "service"
		? "worktree"
		: null;

export function plannedOn(
	device: FakeDevice,
	flow: Flow,
	options: {
		personId?: string | null;
		flowName?: string | null;
		at?: Partial<PlacedDevice>;
		notes?: string[];
		calledFlows?: Record<string, Flow>;
		groups?: PlannedRun["groups"];
	} = {},
): PlannedRun {
	const at: PlacedDevice = {
		device: device as unknown as Device,
		id: device.id,
		name: device.name,
		thisDevice: device.id === HERE,
		hasClone: true,
		...options.at,
	};
	const planned = { id: device.id, name: device.name };
	return {
		plan: {
			device: planned,
			devices: { [device.id]: planned },
			personId:
				options.personId === undefined ? "person-ada" : options.personId,
		},
		notes: options.notes ?? [],
		run: at,
		flow,
		flowName: options.flowName === undefined ? "nightly" : options.flowName,
		flowRevision: null,
		calledFlows: options.calledFlows ?? {},
		calledFlowRevisions: {},
		groups: options.groups ?? [{ at, nodes: flow.nodes }],
	};
}

export function inMemoryStartPorts() {
	const access = inMemoryAccess(HERE);
	const projects = inMemoryProjects();
	const planner = inMemoryRunPlanner();
	const keeper = inMemorySpaceKeeper();
	const hosts = inMemoryHostStarts();
	const runs = inMemoryNewRuns();
	const starters = inMemoryStarters();
	const turns = inMemoryStartTurns();
	const facts = inMemoryRunFacts(HERE);
	const holds = createStartHolds();
	const hours = inMemoryHourFacts();
	let now = 1_000;
	let ids = 0;
	const rules: StartRunHerePorts["rules"] = {
		works,
		resolveInputs: (declared, given) =>
			Object.fromEntries(
				declared.map((input) => [input.name, given?.[input.name] ?? ""]),
			),
		runFolderOn: async (device, run) => {
			if (!device.runFolder) throw new Error("No run folders here.");
			return device.runFolder(run);
		},
		dueAt: (trigger?: RunTrigger) =>
			trigger?.kind === "schedule" ? `due ${trigger.at}` : "",
	};
	return {
		access,
		openSpace: access.openSpace,
		projects,
		planner,
		keeper,
		hosts,
		runs,
		starters,
		turns,
		facts,
		holds,
		hours,
		now: () => now,
		newRunId: () => `run-${++ids}-00000000`,
		deadlineMs: 60_000,
		rules,
		at(time: number) {
			now = time;
		},
	};
}

export type InMemoryStartPorts = ReturnType<typeof inMemoryStartPorts>;
