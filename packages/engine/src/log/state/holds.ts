import {
	type HoldSection,
	type Scope,
	type ServiceSpec,
	scopeKey,
} from "../events";

export type Hold = LeaseHold | ServiceHold;

type HoldBase = {
	nodeId: string;
	scope: Scope | null;
	section: HoldSection | null;
	at: number;
};

export type LeaseHold = HoldBase & {
	kind: "lease";
	name: string;
	ttlMinutes: number;
};

export type ServiceHold = HoldBase & {
	kind: "service";
	deviceId: string;
	cwd: string;
	logPath: string;
	pid: number | null;
	startedAt: string | null;
	spec: ServiceSpec;
};

export function sameService(
	hold: Hold,
	service: { nodeId: string; scope: Scope | null },
): hold is ServiceHold {
	return (
		hold.kind === "service" &&
		hold.nodeId === service.nodeId &&
		scopeKey(hold.scope) === scopeKey(service.scope)
	);
}

export type ScopeExit = {
	stepId: string;
	scope: Scope | null;
	edges: readonly { from: string; to: string }[];
};

export function leavingHolds(holds: readonly Hold[], exit: ScopeExit): Hold[] {
	const key = scopeKey(exit.scope);
	return holds.filter((hold) => {
		if (hold.section === null) return false;
		if (hold.scope?.parentStepId === exit.stepId) return true;
		if (scopeKey(hold.scope) !== key) return false;
		const inside = new Set(hold.section.nodes);
		return exit.edges.some(
			(edge) => inside.has(edge.from) && !inside.has(edge.to),
		);
	});
}

export function holdCovers(
	hold: Hold,
	at: { nodeId: string; scope: Scope | null },
	parentOf: (stepId: string) => { nodeId: string; scope: Scope | null } | null,
): boolean {
	if (hold.section === null) return true;
	const key = scopeKey(hold.scope);
	const seen = new Set<string>();
	for (
		let here: { nodeId: string; scope: Scope | null } | null = at;
		here !== null;
	) {
		if (
			scopeKey(here.scope) === key &&
			hold.section.nodes.includes(here.nodeId)
		) {
			return true;
		}
		const parent = here.scope?.parentStepId;
		if (parent === undefined || seen.has(parent)) return false;
		seen.add(parent);
		here = parentOf(parent);
	}
	return false;
}
