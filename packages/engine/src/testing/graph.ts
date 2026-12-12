import type {
	AgentHarness,
	Decider,
	HarnessName,
} from "@nightshift/agents/types";
import { project, run } from "@nightshift/db/schema";
import {
	type AgentNode,
	type CommandNode,
	FLOW_VERSION,
	type Flow,
	type FlowEdge,
	flowSchema,
} from "@nightshift/flows";
import type { FlowInput } from "@nightshift/flows/testing";
import { now } from "@nightshift/time";
import { eq } from "drizzle-orm";
import { createArtifactStore } from "../artifacts/store";
import type { Device } from "../device/types";
import { compileFlow } from "../graph/compile/compile";
import type {
	LeaseTaker,
	ServiceRunner,
	StepContext,
	StepShared,
} from "../graph/context/context";
import { kindOf } from "../graph/nodes/node-kinds";
import { createRecorders } from "../graph/recorders/recorders";
import { createRunner, type Runner } from "../graph/runner/runner";
import {
	type DriveOutcome,
	driveGraph,
	inputOf,
	openThread,
	type RunGraph,
	type StreamInput,
	type Thread,
	type ThreadDeps,
} from "../graph/runner/thread";
import type { RunnerDeps } from "../graph/runner/turn";
import {
	heldOf,
	type Parked,
	type Pending,
	type PositionState,
	type ResumeValue,
	type RunEvent,
	type RunStateValues,
} from "../graph/state/state";
import { createPlacement } from "../graph/step-placement/step-placement";
import type {
	EngineEventType,
	EnginePayloads,
	LoggedEvent,
} from "../log/events/events";
import type { KeptSteps, TestRun } from "../log/events/run/run-payloads";
import type { InputValues } from "../log/events/step/step-payloads";
import type { RunLog } from "../log/run-log/run-log";
import { selectRunRows } from "../log/run-row/flow-copy";
import { type PlacedRun, runOfCopy } from "../log/run-row/run-row";
import { createRunBus } from "../log/transcript/bus";
import { readMemory } from "../memory";
import { gitAuthorOf } from "../read/people";
import { parseCalledFlows, parseRunFlow } from "../read/run-summary";
import { createRunFolders } from "../run-folders/run-folders";
import { takenOverSecrets } from "../secrets";
import { defaultRunSettings } from "../settings/settings";
import { keptValues } from "../variables/kept";
import { testRunLog } from "./run-log";
import { insertRunRows } from "./run-rows";
import {
	connectionsOf,
	endsWith,
	type Sandbox,
	TEST_DEVICE_ID,
	type TestDeviceDeps,
	testDevice,
} from "./test-support";

export const agent = (
	id: string,
	prompt: string,
	extra: Partial<AgentNode> = {},
): AgentNode => ({
	id,
	type: "agent",
	position: { x: 0, y: 0 },
	prompt,
	harness: "claude-code",
	model: "sonnet",
	permissionMode: "acceptEdits",
	session: "fresh",
	...extra,
});

export const command = (
	id: string,
	cmd: string,
	extra: Partial<CommandNode> = {},
): CommandNode => ({
	id,
	type: "command",
	position: { x: 0, y: 0 },
	command: cmd,
	stdout: "text",
	...extra,
});

export const edge = (
	id: string,
	from: string,
	outcome: FlowEdge["outcome"],
	to: string,
): FlowEdge => ({ id, from, outcome, to });

type FlowFields = Omit<FlowInput, "version">;

export function flowOf(input: FlowFields): Flow;
export function flowOf(
	nodes: FlowInput["nodes"],
	edges?: FlowEdge[],
	extra?: Partial<FlowFields>,
): Flow;
export function flowOf(
	input: FlowFields | FlowInput["nodes"],
	edges: FlowEdge[] = [],
	extra: Partial<FlowFields> = {},
): Flow {
	if (Array.isArray(input)) {
		return flowSchema.parse({
			version: FLOW_VERSION,
			start: input[0]?.id ?? "",
			nodes: input,
			edges,
			...extra,
		});
	}
	return flowSchema.parse({ version: FLOW_VERSION, ...input });
}

export const MINUTE = 1_000;

export type Harness = {
	ctx: StepContext;
	local: TestDeviceDeps;
	log: RunLog;
	runId: string;
	thread: Thread;
	deps: ThreadDeps;
	saver: Thread["saver"];
	config: { configurable: { thread_id: string } };
	graph(): RunGraph;
	events(): Promise<LoggedEvent[]>;
	types(): Promise<string[]>;
};

export type StartOptions = {
	harness?: AgentHarness;
	harnessName?: HarnessName;
	decider?: Decider;
	connections?: TestDeviceDeps["connections"];
	flows?: Record<string, Flow>;
	signal?: AbortSignal;
	now?: () => number;
	inputs?: InputValues;
	branch?: string;
	flowName?: string;
	knowledge?: TestDeviceDeps["knowledge"];
	leases?: LeaseTaker;
	services?: ServiceRunner;
	runFolder?: true;
	keepShapes?: StepShared["keepShapes"];
	keepOutputTypes?: StepShared["keepOutputTypes"];
	test?: TestRun;
	kept?: KeptSteps;
};

let runs = 0;

const NO_SERVICES: ServiceRunner = {
	bringUp: async () => {
		throw new Error("This computer runs no services.");
	},
	stop: async () => {},
	tail: () => "",
};

const NO_LEASES: LeaseTaker = {
	take: async () => {
		throw new Error("This computer keeps no leases.");
	},
	release: async () => {},
};

export function placementOn(
	deviceById: (id: string, run: PlacedRun) => Device,
) {
	return createPlacement({
		device: { id: TEST_DEVICE_ID },
		devices: { deviceById },
		takenOverSecrets,
	});
}

export async function startRun(
	sandbox: Sandbox,
	flow: Flow,
	options: StartOptions = {},
): Promise<Harness> {
	const { db } = sandbox;
	const runId = `run-${++runs}`;
	const projectId = "project-1";
	const flows = options.flows ?? {};
	await db
		.insert(project)
		.values({ id: projectId, spaceId: sandbox.spaceId, name: "repo" })
		.onConflictDoNothing();
	await insertRunRows(db, {
		id: runId,
		spaceId: sandbox.spaceId,
		projectId,
		flowName: options.flowName ?? null,
		flow: JSON.stringify(flow),
		bodyFlows: JSON.stringify(flows),
		title: "test",
		worktreePath:
			options.runFolder || options.branch === "" ? "" : sandbox.repoPath,
		branch: options.runFolder ? "" : (options.branch ?? "nightshift/test"),
		baseRef: options.runFolder ? "" : "main",
		walkerId: sandbox.deviceId,
		deviceId: sandbox.deviceId,
		deviceNames: JSON.stringify({ [sandbox.deviceId]: "Mac" }),
	});
	const log = testRunLog(db, {
		walkerId: sandbox.deviceId,
		dataDir: sandbox.dataDir,
	});
	await log.append({
		type: "RunStarted",
		runId,
		payload: {
			projectId,
			flowName: options.flowName ?? null,
			title: "test",
			start: flow.start,
			inputs: options.inputs ?? {},
			...(options.runFolder ? { runFolder: true as const } : {}),
			...(options.test ? { test: options.test } : {}),
			...(options.kept ? { kept: options.kept } : {}),
		},
	});
	if (!options.runFolder && options.branch !== "") {
		await log.append({
			type: "WorktreeCreated",
			runId,
			payload: {
				worktreePath: sandbox.repoPath,
				branch: options.branch ?? "nightshift/test",
				baseRef: "main",
			},
		});
	}
	const bus = createRunBus();
	const [row] = await selectRunRows(db).where(eq(run.id, runId));
	if (!row) throw new Error("no run row");
	const local: TestDeviceDeps = {
		harnesses: options.harness
			? { [options.harnessName ?? "claude-code"]: options.harness }
			: {},
		...(options.decider ? { decider: options.decider } : {}),
		connections: options.connections ?? connectionsOf(),
		...(options.knowledge ? { knowledge: options.knowledge } : {}),
		runFolders: createRunFolders(sandbox.dataDir),
	};
	const device = () => testDevice(local);
	const shared: StepShared = {
		log,
		bus,
		recorders: createRecorders({ db, bus, log }),
		placement: placementOn(device),
		now: options.now ?? now,
		minuteMs: MINUTE,
		settings: defaultRunSettings,
		kindOf,
		leases: options.leases ?? NO_LEASES,
		services: options.services ?? NO_SERVICES,
		artifacts: createArtifactStore(sandbox.dataDir),
		keptValues: (kept) => keptValues(db, kept),
		remembered: (at) => readMemory(db, at),
		...(options.keepShapes ? { keepShapes: options.keepShapes } : {}),
		...(options.keepOutputTypes
			? { keepOutputTypes: options.keepOutputTypes }
			: {}),
		gitAuthor: (personId) => gitAuthorOf(db, personId),
		runOfCopy: (projectId, shortId) => runOfCopy(db, projectId, shortId),
	};
	const deps: ThreadDeps = {
		shared,
		db,
		flowOf: () => flow,
		calledFlowsOf: () => flows,
	};
	const thread = openThread(row, deps);
	const { ctx, saver } = thread;
	const own = ctx.signal;
	ctx.signal = () => options.signal ?? own();
	return {
		ctx,
		local,
		log,
		runId,
		thread,
		deps,
		saver,
		config: { configurable: { thread_id: runId } },
		graph: () => compileFlow(flow, ctx).compile({ checkpointer: saver }),
		events: () => log.events(runId),
		types: async () => (await log.events(runId)).map((e) => e.type),
	};
}

export type Driven = {
	parked: Parked[];
	events: RunEvent[];
	state: RunStateValues;
	next: string[];
	outcome: DriveOutcome;
};

export async function drive(
	h: Harness,
	input: StreamInput,
	graph: RunGraph = h.thread.graph,
): Promise<Driven> {
	const events: RunEvent[] = [];
	const outcome = await driveGraph(graph, h.runId, input, {
		fence: h.thread.fence,
		onEvent: (event) => events.push(event),
	});
	const snapshot = await graph.getState(h.config);
	return {
		parked: outcome.kind === "parked" ? outcome.interrupts : [],
		events,
		state: snapshot.values as RunStateValues,
		next: [...snapshot.next],
		outcome,
	};
}

export async function walk(
	sandbox: Sandbox,
	flow: Flow,
	options: StartOptions = {},
): Promise<Driven & { h: Harness }> {
	const h = await startRun(sandbox, flow, options);
	return { h, ...(await drive(h, { inputs: options.inputs ?? {} })) };
}

export const resume = (
	h: Harness,
	answer: ResumeValue,
	graph?: RunGraph,
): Promise<Driven> =>
	drive(h, inputOf({ kind: "resume", value: answer }), graph);

export function held(state: Pick<PositionState, "pending">): Pending | null {
	const holds = Object.values(heldOf(state.pending));
	if (holds.length > 1) throw new Error("The state holds several steps.");
	return holds[0] ?? null;
}

export const payloads = <T extends EngineEventType>(
	events: LoggedEvent[],
	type: T,
): EnginePayloads[T][] =>
	events
		.filter((e) => e.type === type)
		.map((e) => e.payload as EnginePayloads[T]);

export function testRunner(
	h: Harness,
	overrides: Partial<Omit<RunnerDeps, "shared">> & {
		shared?: Partial<StepShared>;
	} = {},
): Runner {
	const { shared, ...rest } = overrides;
	const runner = createRunner({
		...h.deps,
		flowOf: parseRunFlow,
		calledFlowsOf: parseCalledFlows,
		...rest,
		shared: { ...h.deps.shared, ...shared },
	});
	endsWith(h.deps.db, runner.release);
	return runner;
}
