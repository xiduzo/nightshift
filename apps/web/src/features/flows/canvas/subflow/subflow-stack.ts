import { isKitName } from "@nightshift/flows";

export type SubflowViewport = { x: number; y: number; zoom: number };

export type SubflowLevel = {
	nodeId: string;
	flow: string;
	viewport?: SubflowViewport;
};

export type SubflowStack = readonly SubflowLevel[];

export function enterSubflow(
	stack: SubflowStack,
	level: { nodeId: string; flow: string },
	viewport?: SubflowViewport,
): SubflowStack {
	const current = stack.at(-1);
	const kept =
		current && viewport
			? [...stack.slice(0, -1), { ...current, viewport }]
			: stack;
	return [...kept, { nodeId: level.nodeId, flow: level.flow }];
}

export function leaveSubflowTo(
	stack: SubflowStack,
	depth: number,
): SubflowStack {
	if (depth >= stack.length) return stack;
	return stack.slice(0, Math.max(0, depth));
}

export function isSubflowCycle(rootFlow: string, stack: SubflowStack): boolean {
	const current = stack.at(-1);
	if (!current) return false;
	return (
		current.flow === rootFlow ||
		stack.slice(0, -1).some((level) => level.flow === current.flow)
	);
}

export type SubflowCrumb = {
	depth: number;
	flow: string;
	nodeId: string | null;
};

export function subflowCrumbs(
	rootFlow: string,
	stack: SubflowStack,
): SubflowCrumb[] {
	return [
		{ depth: 0, flow: rootFlow, nodeId: null },
		...stack.map((level, index) => ({
			depth: index + 1,
			flow: level.flow,
			nodeId: level.nodeId,
		})),
	];
}

export type SubflowContent<F> =
	| { kind: "cycle" }
	| { kind: "loading" }
	| { kind: "missing" }
	| { kind: "invalid" }
	| { kind: "flow"; flow: F };

export function subflowContent<F>(
	rootFlow: string,
	stack: SubflowStack,
	flows: Readonly<Record<string, F | null>> | undefined,
	kitOf: (name: string) => F | undefined = () => undefined,
): SubflowContent<F> | null {
	const current = stack.at(-1);
	if (!current) return null;
	if (isSubflowCycle(rootFlow, stack)) return { kind: "cycle" };
	if (isKitName(current.flow)) {
		const kit = kitOf(current.flow);
		return kit ? { kind: "flow", flow: kit } : { kind: "missing" };
	}
	if (flows === undefined) return { kind: "loading" };
	if (!Object.hasOwn(flows, current.flow)) return { kind: "missing" };
	const flow = flows[current.flow];
	return flow ? { kind: "flow", flow } : { kind: "invalid" };
}

export type SubflowKeyPress = {
	key: string;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	defaultPrevented: boolean;
	inField: boolean;
};

export function subflowKey(press: SubflowKeyPress): "in" | "up" | null {
	if (
		press.defaultPrevented ||
		press.inField ||
		press.metaKey ||
		press.ctrlKey ||
		press.altKey
	)
		return null;
	if (press.key === "i" || press.key === "I") return "in";
	if (press.key === "u" || press.key === "U" || press.key === "Escape")
		return "up";
	return null;
}
