import type { Access } from "../../../access";
import { type Actor, commandOf, permissionOf } from "../../../contract";
import type { RunFacts, Turns, Walkers } from "../../walk";
import { refuseSignal } from "../domain/action-rules";

export type SendSignalPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state">;
	turns: Pick<Turns, "take">;
	walkers: Pick<Walkers, "send">;
};

export type SendSignal = { runId: string; spaceId?: string; name: string };

export const sendSignal =
	(ports: SendSignalPorts) =>
	async (actor: Actor, request: SendSignal): Promise<void> => {
		const { runId: _, spaceId, ...fields } = request;
		const { name } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("signal"),
		});
		if (!walkedHere) {
			refuseSignal(await ports.facts.state(run.id), name);
			const command = commandOf({ kind: "signal", ...fields });
			if (command) await ports.walkers.send(run, actor, command);
			return;
		}
		await ports.turns.take(
			run.id,
			{ kind: "wake", early: true, signal: name },
			{ check: (runState) => refuseSignal(runState, name) },
		);
	};
