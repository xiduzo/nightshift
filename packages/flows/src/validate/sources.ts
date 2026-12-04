import { Refusal } from "@nightshift/refusal";
import {
	FLOW_VERSION,
	type Flow,
	type FlowNodeType,
	nodeProfiles,
} from "../flow";
import { calledFlowNames, flowNameSchema, waitSignalOf } from "../nodes";
import { projectValidation, readFlowJson } from "./flow";
import type {
	FlowDevices,
	FlowIssue,
	FlowListItem,
	LoadedFlow,
	ProjectFlowMap,
} from "./issues";

export type FlowSource =
	| { json: unknown; revision?: string }
	| { jsonError: string };

export type FlowSources = Record<string, FlowSource>;

export function listFlowSources(sources: FlowSources): FlowListItem[] {
	const { flows, loaded } = loadProject(sources);
	const callers = callerIndex(flows);
	return loaded.map((flow) => ({
		name: flow.name,
		path: flow.path,
		description: flow.flow?.description ?? null,
		nodeCount: flow.flow?.nodes.length ?? null,
		errorCount: flow.issues.filter((issue) => issue.severity === "error")
			.length,
		inputs: flow.flow?.inputs ?? [],
		callers: callers.get(flow.name) ?? [],
		devices: devicesOf(flow.name, flows),
		...nodesOf(flow.flow),
	}));
}

export function loadFlowSources(sources: FlowSources): LoadedFlow[] {
	return loadProject(sources).loaded;
}

export function loadFlowSource(sources: FlowSources, name: string): LoadedFlow {
	const reads = readAll(sources);
	const read = reads.get(name);
	if (read === undefined) {
		throw new Refusal("not-found", `The flow "${name}" does not exist.`);
	}
	return loadedFlow(name, read, projectValidation(flowsIn(reads)));
}

export function parsedFlows(sources: FlowSources): Record<string, Flow | null> {
	return flowsIn(readAll(sources));
}

export function callersOf(name: string, flows: ProjectFlowMap): string[] {
	return callerIndex(flows).get(name) ?? [];
}

function callerIndex(flows: ProjectFlowMap): ReadonlyMap<string, string[]> {
	const callers = new Map<string, Set<string>>();
	for (const [caller, flow] of Object.entries(flows)) {
		for (const node of flow?.nodes ?? []) {
			if (node.type !== "call") continue;
			for (const called of calledFlowNames(node)) {
				if (called === caller) continue;
				const known = callers.get(called);
				if (known) known.add(caller);
				else callers.set(called, new Set([caller]));
			}
		}
	}
	return new Map(
		[...callers].map(([called, names]) => [called, [...names].sort()]),
	);
}

function nodesOf(
	flow: Flow | null,
): Pick<FlowListItem, "nodeTypes" | "gateCount" | "signals"> {
	const counts = new Map<FlowNodeType, number>();
	let gateCount = 0;
	const signals = new Set<string>();
	for (const node of flow?.nodes ?? []) {
		if (node.type === "wait") {
			const signal = waitSignalOf(node.until);
			if (signal) signals.add(signal.name);
		}
		if (node.type !== "end") {
			counts.set(node.type, (counts.get(node.type) ?? 0) + 1);
		}
		if (node.type === "decision" && node.by === "person") gateCount += 1;
	}
	const nodeTypes = [...counts]
		.map(([type, count]) => ({ type, count }))
		.sort((a, b) => b.count - a.count);
	return { nodeTypes, gateCount, signals: [...signals].sort() };
}

export function devicesOf(name: string, flows: ProjectFlowMap): FlowDevices {
	const ids = new Set<string>();
	const seen = new Set<string>();
	const walk = (flowName: string) => {
		if (seen.has(flowName)) return;
		seen.add(flowName);
		for (const id of flows[flowName]?.devices ?? []) ids.add(id);
		for (const node of flows[flowName]?.nodes ?? []) {
			const profiles = nodeProfiles(node);
			for (const profile of profiles) ids.add(profile.device);
			const device = "device" in node ? node.device : undefined;
			if (profiles.length === 0 && device !== undefined) ids.add(device);
			if (node.type === "call") calledFlowNames(node).forEach(walk);
		}
	};
	walk(name);
	return { ids: [...ids].sort() };
}

export function canonicalFlowJson(flow: Flow): string {
	const current: Flow = { ...flow, version: FLOW_VERSION };
	return `${JSON.stringify(current, null, "\t")}\n`;
}

const MAX_FLOW_NAME = 60;

export function suffixedName(name: string, taken: ReadonlySet<string>): string {
	if (!taken.has(name)) return name;
	for (let n = 2; ; n++) {
		const suffix = `-${n}`;
		const base = name
			.slice(0, MAX_FLOW_NAME - suffix.length)
			.replace(/-+$/, "");
		const candidate = `${base}${suffix}`;
		if (!taken.has(candidate)) return candidate;
	}
}

const FALLBACK_NAME = "imported-flow";

export function flowNameOfFile(fileName: string): string {
	const name = fileName
		.replace(/\.json$/i, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+/, "")
		.slice(0, MAX_FLOW_NAME)
		.replace(/-+$/, "");
	return flowNameSchema.safeParse(name).success ? name : FALLBACK_NAME;
}

type FlowRead = ReturnType<typeof readFlowJson> | { jsonError: string };

function readAll(sources: FlowSources): ReadonlyMap<string, FlowRead> {
	return new Map(
		Object.entries(sources)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([name, file]) => [
				name,
				"json" in file ? readFlowJson(file.json) : file,
			]),
	);
}

function flowsIn(
	reads: ReadonlyMap<string, FlowRead>,
): Record<string, Flow | null> {
	const flows: Record<string, Flow | null> = {};
	for (const [name, read] of reads) {
		flows[name] = "flow" in read ? read.flow : null;
	}
	return flows;
}

function loadProject(sources: FlowSources): {
	flows: ProjectFlowMap;
	loaded: LoadedFlow[];
} {
	const reads = readAll(sources);
	const flows = flowsIn(reads);
	const issuesOf = projectValidation(flows);
	return {
		flows,
		loaded: [...reads].map(([name, read]) => loadedFlow(name, read, issuesOf)),
	};
}

function loadedFlow(
	name: string,
	read: FlowRead,
	issuesOf: (name: string, flow: Flow) => FlowIssue[],
): LoadedFlow {
	if ("jsonError" in read) {
		return {
			name,
			path: name,
			flow: null,
			flowUnread: "invalid",
			issues: [
				{ severity: "error", message: `Not valid JSON: ${read.jsonError}` },
			],
		};
	}
	return read.flow
		? { name, path: name, flow: read.flow, issues: issuesOf(name, read.flow) }
		: {
				name,
				path: name,
				flow: null,
				flowUnread: read.why,
				issues: read.issues,
			};
}
