import type { Access } from "../../../access";
import { type Actor, commandOf, permissionOf } from "../../../contract";
import type { deriveSteps } from "../../../read";
import { refuseUnless } from "../../../run-status";
import type { RunFacts, StartHolds, Turns, Walkers } from "../../walk";
import { refuseRestart } from "../domain/action-rules";

export type RestartStepPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state">;
	turns: Pick<Turns, "take">;
	walkers: Pick<Walkers, "send">;
	holds: Pick<StartHolds, "start">;
	deriveSteps: typeof deriveSteps;
};

export type RestartStep = {
	runId: string;
	spaceId?: string;
	stepId?: string;
	prompt?: string;
};

export const restartStep =
	(ports: RestartStepPorts) =>
	async (actor: Actor, request: RestartStep): Promise<void> => {
		const { facts, turns } = ports;
		const { runId: _, spaceId, ...fields } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("restart"),
		});
		if (!walkedHere) {
			const runState = await facts.state(run.id);
			refuseUnless(
				"restart",
				runState.status,
				false,
				runState.end?.result ?? null,
			);
			const command = commandOf({ kind: "restart", ...fields });
			if (command) await ports.walkers.send(run, actor, command);
			return;
		}
		const { stepId, prompt } = request;
		await ports.holds.start(run.spaceId, () =>
			turns.take(
				run.id,
				{
					kind: "restart",
					by: "person",
					...(prompt !== undefined ? { prompt } : {}),
				},
				{
					check: (runState) =>
						refuseRestart(runState, ports.deriveSteps(runState), stepId),
				},
			),
		);
	};
