import type { RunFacts, Turns } from "../../walk";
import { NO_CHECKPOINT } from "../domain/move-rules";
import type { WalkHandover } from "./ports";

export type ArriveRunPorts = {
	facts: Pick<RunFacts, "events" | "append" | "state">;
	turns: Pick<Turns, "hold" | "forget" | "restore" | "continueTranscriptAfter">;
	handover: Pick<
		WalkHandover,
		"arriving" | "takeCheckpoint" | "takeTranscripts"
	>;
};

export const arriveRun =
	(ports: ArriveRunPorts) =>
	async (runId: string): Promise<void> => {
		const { facts, turns, handover } = ports;
		await turns.hold(
			runId,
			async ({ row }) => {
				const events = await facts.events(runId);
				const moved = events.findLast((e) => e.type === "WalkerMoved");
				if (
					moved?.type !== "WalkerMoved" ||
					!(await handover.arriving(runId))
				) {
					return;
				}
				if (!(await handover.takeCheckpoint(row))) {
					throw new Error(NO_CHECKPOINT);
				}
				const lastSeq = await handover.takeTranscripts(row);
				await facts.append({
					type: "WalkerArrived",
					runId,
					payload: { from: moved.payload.from },
				});
				turns.continueTranscriptAfter(runId, lastSeq);
				turns.forget(runId);
				turns.restore(runId, await facts.state(runId));
			},
			{ arrival: true },
		);
	};
