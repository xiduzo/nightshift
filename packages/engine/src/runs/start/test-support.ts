import {
	type AgentNode,
	FLOW_VERSION,
	type Flow,
	type FlowNode,
	flowSchema,
} from "@nightshift/flows";
import { runRecord } from "../../access/adapters/out/in-memory-run-records";
import type { Actor } from "../../contract";
import type { EngineEventType, EnginePayloads, LoggedEvent } from "../../log";
import {
	fakeDevice,
	type InMemoryStartPorts,
	inMemoryStartPorts,
	plannedOn,
	works,
} from "./adapters/out/in-memory-start-ports";

export const SPACE = "space-1";
export const PROJECT = "project-1";
export const EARLIER = "run-earlier";
const COMMIT = "c".repeat(40);
export const ADA: Actor = { personId: "person-ada", door: "session" };

export const SIX = ["one", "two", "three", "four", "five", "six"];

export const agent = (id: string, prompt = `Do ${id}`): AgentNode => ({
	id,
	type: "agent",
	position: { x: 0, y: 0 },
	label: `Step ${id}`,
	prompt,
	harness: "claude-code",
	model: "sonnet",
	permissionMode: "acceptEdits",
	session: "fresh",
});

export const request = (id: string, path = id): FlowNode => ({
	id,
	type: "web-request",
	position: { x: 0, y: 0 },
	label: `Step ${id}`,
	method: "GET",
	url: `https://example.com/${path}`,
});

export function line(nodes: FlowNode[], more: Partial<Flow> = {}): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [{ name: "topic", type: "text" }],
		outputs: [],
		start: nodes[0]?.id ?? "",
		nodes,
		edges: nodes.slice(1).map((node, i) => ({
			id: `e${i}`,
			from: nodes[i]?.id ?? "",
			outcome: "pass",
			to: node.id,
		})),
		...more,
	};
}

export const sixSteps = (changed: Record<string, string> = {}): Flow =>
	line(SIX.map((id) => request(id, changed[id])));

export const againRules = {
	works,
	flowOf: (run: { flow: string }): Flow =>
		flowSchema.parse(JSON.parse(run.flow)),
};

export function earlierEvents(
	options: {
		finished?: readonly string[];
		failed?: string | null;
		end?: EnginePayloads["RunEnded"]["status"] | null;
		test?: boolean;
	} = {},
): LoggedEvent[] {
	const events: LoggedEvent[] = [];
	const push = <T extends EngineEventType>(
		type: T,
		payload: EnginePayloads[T],
		stepId: string | null = null,
	) => {
		events.push({
			seq: events.length + 1,
			runId: EARLIER,
			stepId,
			sessionId: null,
			type,
			payload,
			at: 1_000 + events.length * 10,
		} as LoggedEvent);
	};
	push("RunStarted", {
		projectId: PROJECT,
		flowName: "nightly",
		title: "nightly",
		start: "one",
		inputs: { topic: "bikes" },
		trigger: { kind: "schedule", scheduleId: "s1", at: 500 },
		...(options.test ? { test: { pinned: {}, skipped: {} } } : {}),
	});
	push("WorktreeCreated", {
		worktreePath: "/copies/earlier",
		branch: "nightshift/earlier",
		baseRef: COMMIT,
	});
	const start = (nodeId: string) =>
		push(
			"StepStarted",
			{
				nodeId,
				nodeType: "agent",
				visit: 1,
				transcriptPath: `/transcripts/${nodeId}.ndjson`,
				logPath: null,
				deviceId: "this-computer",
			},
			`step-${nodeId}`,
		);
	for (const nodeId of options.finished ?? SIX.slice(0, 4)) {
		start(nodeId);
		push(
			"StepEnded",
			{
				outcome: "pass",
				outputs: { outcome: "pass", summary: `${nodeId} done`, visit: 1 },
				error: null,
			},
			`step-${nodeId}`,
		);
	}
	const failed = options.failed === undefined ? "five" : options.failed;
	if (failed !== null) {
		start(failed);
		push(
			"StepEnded",
			{ outcome: "error", outputs: { visit: 1 }, error: "It broke." },
			`step-${failed}`,
		);
	}
	const end = options.end === undefined ? "failed" : options.end;
	if (end !== null) {
		push("RunEnded", {
			status: end,
			reason: end === "failed" ? "It broke." : null,
			endReason: end === "finished" ? "finished" : "_OTHER",
		});
	}
	return events;
}

export function afterEarlierRun(
	options: Parameters<typeof earlierEvents>[0] & {
		flow?: Flow;
		newest?: Flow;
		flowName?: string | null;
		baseRef?: string;
	} = {},
): { ports: InMemoryStartPorts; events: LoggedEvent[] } {
	const ports = inMemoryStartPorts();
	ports.access.members.join(SPACE, "person-ada", "member");
	ports.projects.add({ id: PROJECT, spaceId: SPACE });
	ports.access.runs.add(
		runRecord({
			id: EARLIER,
			spaceId: SPACE,
			projectId: PROJECT,
			flowName: options.flowName === undefined ? "nightly" : options.flowName,
			flow: JSON.stringify(options.flow ?? sixSteps()),
			baseRef: options.baseRef ?? "main",
		}),
	);
	const events = earlierEvents(options);
	ports.facts.seed(EARLIER, events);
	const device = fakeDevice();
	ports.planner.planWith(async (input) =>
		plannedOn(device, options.newest ?? sixSteps({ five: "five-better" }), {
			personId: input.start.startedBy ?? null,
		}),
	);
	return { ports, events };
}
