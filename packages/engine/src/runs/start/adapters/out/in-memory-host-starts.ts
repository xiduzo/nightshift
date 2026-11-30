import { HostUnreachableError, type StartRunInput } from "../../../../contract";
import type { RunSummary } from "../../../../read";
import type { HostStarts } from "../../application/ports";

export function inMemoryHostStarts() {
	const arrived = new Map<string, RunSummary>();
	let reachable = true;
	const twin = {
		started: [] as (StartRunInput & { spaceId: string })[],
		unreachable() {
			reachable = false;
		},
		arrive(runId: string, summary: RunSummary) {
			arrived.set(runId, summary);
		},

		async start(input: StartRunInput & { spaceId: string }) {
			if (!reachable) throw new HostUnreachableError();
			twin.started.push(input);
			return { runId: `run-on-host-${twin.started.length}` };
		},
		async arrived(run: { runId: string; spaceId: string; projectId: string }) {
			return arrived.get(run.runId) ?? null;
		},
	};
	return twin satisfies HostStarts;
}

export type InMemoryHostStarts = ReturnType<typeof inMemoryHostStarts>;
