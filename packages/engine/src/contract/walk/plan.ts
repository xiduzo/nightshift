import { type FlowNode, type ProfileRef, profileOf } from "@nightshift/flows";

export type StartedByNightShift = null;

type RunStarter = string | StartedByNightShift;

export type RunPlan = {
	device: PlannedDevice;
	devices: Record<string, PlannedDevice>;
	personId: RunStarter;
	fallbacks?: RunFallbacks;
};

export type NodeFields = {
	harness?: string;
	model?: string;
	permissionMode?: string;
	effort?: string;
	clis?: string[];
	connections?: string[];
	decider?: string;
	address?: unknown;
};

export type FallbackDevice = PlannedDevice & {
	profile?: ProfileRef;
	fields?: NodeFields;
};

export type RunFallbacks = {
	run: FallbackDevice[];
	nodes: Record<string, FallbackDevice[]>;
	hostId?: string;
};

export function fallbackKey(node: FlowNode): string {
	const ref = profileOf(node);
	const device =
		ref !== undefined
			? `${ref.device}\u0000${ref.profile}`
			: "device" in node
				? String(node.device)
				: "";
	return `${node.id}\u0000${device}`;
}

export type PlannedDevice = { id: string; name: string };
