import type { Runner } from "../../graph";
import {
	type LogRunFactsDeps,
	logRunFacts,
} from "./adapters/out/log-run-facts";
import {
	type RelayWalkersDeps,
	relayWalkers,
} from "./adapters/out/relay-walkers";
import { runnerTurns } from "./adapters/out/runner-turns";
import type { RunFacts, Turns, Walkers } from "./application/ports";
import { createStartHolds, type StartHolds } from "./domain/start-holds";

export type WalkDeps = {
	facts: LogRunFactsDeps;
	runner: Runner;
	walkers: RelayWalkersDeps;
};

export type Walk = {
	holds: StartHolds;
	facts: RunFacts;
	turns: Turns;
	walkers: Walkers;
};

export function wireWalk(deps: WalkDeps): Walk {
	return {
		holds: createStartHolds(),
		facts: logRunFacts(deps.facts),
		turns: runnerTurns(deps.runner),
		walkers: relayWalkers(deps.walkers),
	};
}
