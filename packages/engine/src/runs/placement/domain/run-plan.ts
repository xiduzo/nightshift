import {
	calledFlowNames,
	type Flow,
	type FlowNode,
	profileOf,
	runsAs,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import {
	NotOnThisComputer,
	type PlannedDevice,
	type StartRunInput,
} from "../../../contract";
import { withComputerAgents } from "./computer-agents";
import { chooseDevices } from "./device-order";
import { namedDevice, placeNodes } from "./node-places";
import type { PlacedOn, PlanLookups, PlanOf, PlanRules } from "./plan-shapes";

const planned = (at: PlannedDevice): PlannedDevice => ({
	id: at.id,
	name: at.name,
});

export async function planRun<D, C>(
	start: StartRunInput,
	devices: PlanLookups<D>,
	personId: string | null,
	byPerson: boolean,
	rules: PlanRules<D, C>,
): Promise<PlanOf<D>> {
	const { walker } = devices;
	const loaded = rules.flowsForRun(await devices.flows(start.projectId), start);
	const standIns = standInIds(start);
	const root = withoutNodes(loaded.flow, standIns);
	const calledNames = calledFrom(root, loaded.calledFlows);
	const chosen = await chooseDevices(
		[root, ...calledNames.map((name) => loaded.calledFlows[name] as Flow)],
		start,
		byPerson,
		devices,
		rules,
	);
	const { run } = chosen;
	if (run !== walker && !run.hasClone) {
		throw new Refusal(
			"conflict",
			`${run.name} does not have this project. Add its folder there first.`,
		);
	}
	if (run === walker && !walker.hasClone) {
		throw new NotOnThisComputer();
	}
	const { flows, named, byId } = await placeNodes(
		await withComputerAgents(chosen.flows, calledNames, run, devices),
		run,
		devices,
		rules,
	);
	const [placed, ...called] = flows as [Flow, ...Flow[]];
	const calledByName = new Map(
		calledNames.map((name, i) => [name, called[i] as Flow]),
	);
	const flow = withNodesOf(placed, loaded.flow, standIns);
	const groups = new Map<PlacedOn<D>, Set<FlowNode>>();
	const seen = new Set<string>();
	const group = (body: Flow, key: string, around: PlacedOn<D>) => {
		if (seen.has(`${key}\u0000${around.id}`)) return;
		seen.add(`${key}\u0000${around.id}`);
		for (const node of body.nodes.flatMap(runsAs)) {
			const ref = profileOf(node);
			const id = namedDevice(node);
			const at =
				ref !== undefined
					? (byId.get(ref.device) ?? run)
					: id !== undefined
						? (named.get(id) ?? run)
						: around;
			groups.set(at, (groups.get(at) ?? new Set()).add(node));
			if (node.type !== "call") continue;
			const inner = calledByName.get(node.flow);
			if (inner) group(inner, node.flow, at);
		}
	};
	group(placed, "", run);
	const offPlan = chosen.fallbacks
		? [...chosen.fallbacks.run, ...Object.values(chosen.fallbacks.nodes).flat()]
		: [];
	return {
		notes: chosen.notes,
		plan: {
			...(chosen.fallbacks ? { fallbacks: chosen.fallbacks } : {}),
			device: planned(run),
			devices: Object.fromEntries(
				[...offPlan, run, ...named.values(), ...byId.values()].map((at) => [
					at.id,
					planned(at),
				]),
			),
			personId,
		},
		run,
		flow,
		flowName: loaded.flowName,
		flowRevision: loaded.flowRevision,
		calledFlowRevisions: loaded.calledFlowRevisions,
		calledFlows: Object.fromEntries(
			Object.entries(loaded.calledFlows).map(([name, called]) => [
				name,
				calledByName.get(name) ?? called,
			]),
		),
		groups: [...groups].map(([at, nodes]) => ({ at, nodes: [...nodes] })),
	};
}

function standInIds(start: StartRunInput): ReadonlySet<string> {
	return new Set([
		...Object.keys(start.test?.pinned ?? {}),
		...Object.keys(start.test?.skipped ?? {}),
	]);
}

function withoutNodes(flow: Flow, ids: ReadonlySet<string>): Flow {
	if (ids.size === 0) return flow;
	return { ...flow, nodes: flow.nodes.filter((node) => !ids.has(node.id)) };
}

function withNodesOf(
	placed: Flow,
	whole: Flow,
	ids: ReadonlySet<string>,
): Flow {
	if (ids.size === 0) return placed;
	const byId = new Map(placed.nodes.map((node) => [node.id, node]));
	return {
		...placed,
		nodes: whole.nodes.map((node) => byId.get(node.id) ?? node),
	};
}

function calledFrom(root: Flow, called: Record<string, Flow>): string[] {
	const reached = new Set<string>();
	const visit = (flow: Flow) => {
		for (const node of flow.nodes) {
			const names = node.type === "call" ? calledFlowNames(node) : [];
			for (const name of names) {
				if (reached.has(name) || !Object.hasOwn(called, name)) continue;
				reached.add(name);
				visit(called[name] as Flow);
			}
		}
	};
	visit(root);
	return Object.keys(called).filter((name) => reached.has(name));
}
