import {
	FLOW_VERSION,
	type FlowNode,
	type FlowNodeType,
} from "@nightshift/flows";
import type { Capabilities, Device } from "../../device";
import { type NodeKind, onDevice, type Requirement } from "../context";
import { kindOf, kindOfType, missingNames, NODE_KINDS } from "../nodes";

export const readsTheFlow: Requirement = (_nodes, has) => {
	if (has.flowVersion >= FLOW_VERSION) return null;
	return olderNightShift(has.elsewhere ?? "this computer");
};

export function olderNightShift(name: string): string {
	return `${name} runs an older version of Night Shift. Update Night Shift on ${name}.`;
}

export const connectionsExist: Requirement = (nodes, has) => {
	const unknown = missingNames(
		nodes,
		(node) => kindOf(node).connections(node),
		new Set(has.connections),
	);
	if (unknown.length === 0) return null;
	return unknown
		.map(
			({ name, nodeIds }) =>
				`The flow uses the connection "${name}" (${nodeIds.join(", ")}), but no connection has that name${onDevice(has)}. Add it under Agents → Tools.`,
		)
		.join(" ");
};

function ofKind(kind: NodeKind): Requirement[] {
	return kind.requirements.map(
		(requirement) => (nodes, has) =>
			requirement(
				nodes.filter((n) => n.type === kind.type),
				has,
			),
	);
}

export const REQUIREMENTS: readonly Requirement[] = [
	readsTheFlow,
	connectionsExist,
	...(Object.keys(NODE_KINDS) as FlowNodeType[]).flatMap((type) =>
		ofKind(kindOfType(type)),
	),
];

export function capabilitiesFor(
	nodes: readonly FlowNode[],
	device: Pick<Device, "capabilities">,
): Promise<Capabilities> {
	const programs = new Set(nodes.flatMap((n) => kindOf(n).programs(n)));
	return device.capabilities({ programs: [...programs] });
}

export function refusalOf(
	nodes: readonly FlowNode[],
	has: Capabilities,
): string | null {
	for (const requirement of REQUIREMENTS) {
		const why = requirement(nodes, has);
		if (why !== null) return why;
	}
	return null;
}

export type FitDevice = {
	name: string;
	offline?: boolean;
	hasClone: boolean;
	offered?: object;
};

export async function unfit(
	at: FitDevice,
	nodes: readonly FlowNode[],
	has: () => Promise<Capabilities | null>,
): Promise<string | null> {
	if (at.offline) return `${at.name} is offline`;
	if (
		!at.hasClone &&
		nodes.some((node) => kindOf(node).works(node) === "worktree")
	) {
		return `${at.name} does not have this project`;
	}
	if (at.offered) return null;
	const known = await has();
	if (known === null) return `${at.name} cannot be reached`;
	const why = refusalOf(nodes, known);
	return why === null ? null : `${at.name}: ${why}`;
}
