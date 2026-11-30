import { type Flow, type FlowNode, tierNode } from "../flow";
import { type CallNode, isPersonTier } from "../nodes";
import { TEMPLATE_REF, templateRefs } from "../template";
import { calledFlow, type ProjectFlowMap } from "../validate";

export type Known = ReadonlyMap<string, string>;

export function knownText(template: string, known: Known): string | null {
	const readsOnlyKnown = templateRefs(template).every(
		(ref) => ref.path.length === 0 && known.has(ref.name),
	);
	if (!readsOnlyKnown) return null;
	return template.replace(
		TEMPLATE_REF,
		(_raw: string, name: string) => known.get(name) ?? "",
	);
}

type CalledRun = { flow: string; inputs: Readonly<Record<string, string>> };

function callRuns(node: CallNode): CalledRun[] {
	const tiers = (node.cascade ?? []).flatMap((tier, index) => {
		if (isPersonTier(tier)) return [];
		const run = tierNode(node, index);
		return run === null ? [] : [{ flow: run.flow, inputs: run.inputs }];
	});
	return [{ flow: node.flow, inputs: node.inputs }, ...tiers];
}

function calledInputs(
	called: Flow,
	run: CalledRun,
	each: string | undefined,
	known: Known,
): Known {
	const values = new Map<string, string>();
	for (const input of called.inputs) {
		if (input.name === each) continue;
		const binding = Object.hasOwn(run.inputs, input.name)
			? run.inputs[input.name]
			: undefined;
		const bound = binding === undefined ? "" : knownText(binding, known);
		if (bound === null) continue;
		if (bound.trim() !== "") values.set(input.name, bound);
		else if (input.default !== undefined && input.default.trim() !== "") {
			values.set(input.name, input.default);
		}
	}
	return values;
}

export type CalledFlowsOptions = { flows?: ProjectFlowMap; name?: string };

export type CallStep = { node: CallNode; flow: string };

export type CalledFlowsVisit = (
	node: FlowNode,
	known: Known,
	trail: readonly CallStep[],
) => void;

function walk(
	flow: Flow,
	known: Known,
	flows: ProjectFlowMap,
	chain: readonly string[],
	trail: readonly CallStep[],
	visit: CalledFlowsVisit,
): void {
	for (const node of flow.nodes) {
		visit(node, known, trail);
		if (node.type !== "call") continue;
		for (const run of callRuns(node)) {
			if (chain.includes(run.flow)) continue;
			const called = calledFlow(run.flow, flows);
			if (called === undefined) continue;
			walk(
				called,
				calledInputs(called, run, node.each?.as, known),
				flows,
				[...chain, run.flow],
				[...trail, { node, flow: run.flow }],
				visit,
			);
		}
	}
}

export function walkCalledFlows(
	flow: Flow,
	options: CalledFlowsOptions,
	visit: CalledFlowsVisit,
): void {
	const own: CalledRun = { flow: options.name ?? "", inputs: {} };
	walk(
		flow,
		calledInputs(flow, own, undefined, new Map()),
		options.flows ?? {},
		options.name === undefined ? [] : [options.name],
		[],
		visit,
	);
}
