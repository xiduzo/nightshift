import { everyProfileOf, runsAs } from "../agents";
import type { Flow } from "../flow";
import { type ProfileRef, sameProfileRef } from "../nodes";
import { type CalledFlowsOptions, walkCalledFlows } from "./called-flows";

export type FlowConfigUse = {
	connections: string[];
	clis: string[];
	profiles: ProfileRef[];
};

export function flowConfigUse(
	flow: Flow,
	options: CalledFlowsOptions = {},
): FlowConfigUse {
	const connections = new Set<string>();
	const clis = new Set<string>();
	const profiles: ProfileRef[] = [];
	walkCalledFlows(flow, options, (node) => {
		if (node.type === "tool") connections.add(node.connection);
		for (const agent of runsAs(node)) {
			if (agent.type !== "agent") continue;
			for (const name of agent.connections ?? []) connections.add(name);
			for (const name of agent.clis ?? []) clis.add(name);
		}
		for (const profile of everyProfileOf(node)) {
			if (!profiles.some((known) => sameProfileRef(known, profile))) {
				profiles.push(profile);
			}
		}
	});
	return { connections: [...connections], clis: [...clis], profiles };
}
