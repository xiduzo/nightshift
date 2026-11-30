import type { Access } from "../../../access";
import { type Actor, commandOf, permissionOf } from "../../../contract";
import type { RunFacts, Turns, Walkers } from "../../walk";
import { stopAfterStepEvent, stopTravels } from "../domain/action-rules";

export type StopRunPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state" | "append" | "changed">;
	turns: Pick<Turns, "take" | "hold">;
	walkers: Pick<Walkers, "send">;
};

export type StopRun = {
	runId: string;
	spaceId?: string;
	when?: "now" | "after-step" | "cancel-after-step";
};

export const stopRun =
	(ports: StopRunPorts) =>
	async (actor: Actor, request: StopRun): Promise<void> => {
		const { facts, turns } = ports;
		const { runId: _, spaceId, ...fields } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("stop"),
		});
		if (!walkedHere) {
			if (!stopTravels(await facts.state(run.id))) return;
			const command = commandOf({ kind: "stop", ...fields });
			if (command) await ports.walkers.send(run, actor, command);
			return;
		}
		const { when } = request;
		if (when !== "after-step" && when !== "cancel-after-step") {
			await turns.take(run.id, { kind: "stop", by: "person" });
			return;
		}
		await turns.hold(run.id, async ({ runState }) => {
			const type = stopAfterStepEvent(runState, when === "after-step");
			if (type === null) return;
			await facts.append({ type, runId: run.id, payload: {} });
			facts.changed(run.id);
		});
	};
