import type { Database } from "@nightshift/db";
import { HostUnreachableError, type Relay } from "../../../../contract";
import { hasRunRow, type RunLog } from "../../../../log";
import type { RunSummary } from "../../../../read";
import type { HostStarts } from "../../application/ports";

const RUN_ARRIVES_MS = 30_000;

const LOOK_EVERY_MS = 200;

export type RelayHostStartsDeps = {
	db: Database;
	log: Pick<RunLog, "events">;
	relay?: Pick<Relay, "startRun">;
	now(): number;
	runSummary(spaceId: string, runId: string): Promise<RunSummary | null>;
	arrivesWithinMs?: number;
};

export function relayHostStarts(deps: RelayHostStartsDeps): HostStarts {
	const { db, log, relay } = deps;
	return {
		async start(input) {
			if (!relay) throw new HostUnreachableError();
			return relay.startRun(input);
		},
		async arrived({ runId, spaceId }) {
			const deadline = deps.now() + (deps.arrivesWithinMs ?? RUN_ARRIVES_MS);
			while (deps.now() < deadline) {
				if (
					(await hasRunRow(db, runId)) &&
					(await log.events(runId)).length > 0
				) {
					const summary = await deps.runSummary(spaceId, runId);
					if (summary) return summary;
				}
				await Bun.sleep(LOOK_EVERY_MS);
			}
			return null;
		},
	};
}
