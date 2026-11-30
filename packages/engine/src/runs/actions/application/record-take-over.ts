import type { Access } from "../../../access";
import { type Actor, permissionOf, personOf } from "../../../contract";
import type { lastHarnessSession } from "../../../read";
import { RunRefusal, WALKED_ELSEWHERE } from "../../../run-status";
import type { RunFacts, Turns } from "../../walk";
import { takenOverBefore } from "../domain/action-rules";

export type RecordTakeOverPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "append">;
	turns: Pick<Turns, "hold">;
	lastHarnessSession: typeof lastHarnessSession;
};

export type RecordTakeOver = { runId: string; spaceId?: string };

export const recordTakeOver =
	(ports: RecordTakeOverPorts) =>
	async (actor: Actor, request: RecordTakeOver): Promise<void> => {
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId: request.spaceId,
			need: permissionOf("take-over"),
		});
		if (!walkedHere) throw new RunRefusal("walked-elsewhere", WALKED_ELSEWHERE);
		const by = personOf(actor);
		await ports.turns.hold(run.id, async ({ runState }) => {
			const last = ports.lastHarnessSession(runState);
			if (!last?.stepId) return;
			if (takenOverBefore(runState, last.stepId, by)) return;
			await ports.facts.append({
				type: "RunTakenOver",
				runId: run.id,
				stepId: last.stepId,
				payload: { by, harness: last.harness },
			});
		});
	};
