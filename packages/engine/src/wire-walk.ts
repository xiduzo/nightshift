import type { Runner } from "./graph";
import type { RunBus, RunLog } from "./log";
import type { Peers } from "./peers";
import { wireWalk } from "./runs";

export function wireEngineWalk(deps: {
	log: RunLog;
	bus: RunBus;
	runner: Runner;
	peers: Pick<Peers, "relay" | "runs">;
}) {
	const { relay, runs } = deps.peers;
	return wireWalk({
		facts: { log: deps.log, bus: deps.bus },
		runner: deps.runner,
		walkers: {
			...(relay ? { relay } : {}),
			pendingCommands: runs.pendingCommands,
		},
	});
}
