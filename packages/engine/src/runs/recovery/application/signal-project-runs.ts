import { RunRefusal } from "../../../run-status";
import type { RunFacts, Turns } from "../../walk";
import {
	hears,
	type ProjectSignal,
	refuseUnlessWaiting,
	type SignalTally,
} from "../domain/signal-match";
import type { Waits } from "./ports";

export type SignalProjectRunsPorts = {
	waits: Pick<Waits, "waitedFor">;
	facts: Pick<RunFacts, "state">;
	turns: Pick<Turns, "take">;
};

export const signalProjectRuns =
	(ports: SignalProjectRunsPorts) =>
	async (projectId: string, signal: ProjectSignal): Promise<SignalTally> => {
		const tally: SignalTally = {
			woke: 0,
			otherKey: 0,
			noRule: 0,
			elsewhere: 0,
			gone: 0,
			failed: 0,
		};
		const waited = await ports.waits.waitedFor(projectId, signal.name);
		for (const { runId, here } of waited) {
			const heard = await hears((await ports.facts.state(runId)).sleep, signal);
			if (heard === "not-waiting") continue;
			if (heard === "other-key") tally.otherKey++;
			else if (heard === "no-rule") tally.noRule++;
			else if (!here) tally.elsewhere++;
			else {
				try {
					await ports.turns.take(
						runId,
						{
							kind: "wake",
							early: true,
							signal: signal.name,
							data: signal.data,
						},
						{ whenFull: "queue", check: refuseUnlessWaiting(signal) },
					);
					tally.woke++;
				} catch (error) {
					if (error instanceof RunRefusal) tally.gone++;
					else {
						tally.failed++;
						console.error(`[signals] could not wake run ${runId}`, error);
					}
				}
			}
		}
		return tally;
	};
