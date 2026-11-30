import { Refusal } from "@nightshift/refusal";
import {
	FLOW_VERSION,
	type Flow,
	type FlowNodeType,
	nodeProfiles,
	readFlow,
} from "../flow";
import { calledFlowNames, flowNameSchema, waitSignalOf } from "../nodes";
import { parseFlow } from "./flow";
import type {
	FlowDevices,
	FlowListItem,
	LoadedFlow,
	ProjectFlowMap,
} from "./issues";

export type FlowSource =
	| { json: unknown; revision?: string }
	| { jsonError: string };

export type FlowSources = Record<string, FlowSource>;

export function listFlowSources(sources: FlowSources): FlowListItem[] {
	const files = sorted(sources);
	const flows = flowsOf(files);
	const items: FlowListItem[] = [];
	for (const [name, file] of files) {
		const loaded = loadedFlow(name, file, flows);
		items.push({
			name: loaded.name,
			path: loaded.path,
			description: loaded.flow?.description ?? null,
			nodeCount: loaded.flow?.nodes.length ?? null,
			errorCount: loaded.issues.filter((issue) => issue.severity === "error")
				.length,
			inputs: loaded.flow?.inputs ?? [],
			callers: callersOf(name, flows),
			devices: devicesOf(name, flows),
			...nodesOf(loaded.flow),
		});
	}
	return items;
}

export function loadFlowSource(sources: FlowSources, name: string): LoadedFlow {
	const files = sorted(sources);
	const file = files.get(name);
	if (file === undefined) {
		throw new Refusal("not-found", `The flow "${name}" does not exist.`);
	}
	return loadedFlow(name, file, flowsOf(files));
}

export function parsedFlows(sources: FlowSources): Record<string, Flow | null> {
	return flowsOf(sorted(sources));
}

export function callersOf(name: string, flows: ProjectFlowMap): string[] {
	return Object.entries(flows)
		.filter(
			([caller, flow]) =>
				caller !== name &&
				(flow?.nodes ?? []).some(
					(node) =>
						node.type === "call" && calledFlowNames(node).includes(name),
				),
		)
		.map(([caller]) => caller)
		.sort();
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

function sorted(sources: FlowSources): ReadonlyMap<string, FlowSource> {
	return new Map(
		Object.entries(sources).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
	);
}

function flowsOf(
	files: ReadonlyMap<string, FlowSource>,
): Record<string, Flow | null> {
	const flows: Record<string, Flow | null> = {};
	for (const [name, file] of files) {
		flows[name] = "json" in file ? readFlow(file.json).flow : null;
	}
	return flows;
}

function loadedFlow(
	name: string,
	file: FlowSource,
	flows: Readonly<Record<string, Flow | null>>,
): LoadedFlow {
	if (!("json" in file)) {
		return {
			name,
			path: name,
			flow: null,
			flowUnread: "invalid",
			issues: [
				{ severity: "error", message: `Not valid JSON: ${file.jsonError}` },
			],
		};
	}
	const parsed = parseFlow(file.json, { flows, name });
	return parsed.flow
		? { name, path: name, flow: parsed.flow, issues: parsed.issues }
		: {
				name,
				path: name,
				flow: null,
				flowUnread: parsed.why,
				issues: parsed.issues,
			};
}
