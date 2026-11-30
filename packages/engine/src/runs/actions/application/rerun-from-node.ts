import type { Access } from "../../../access";
import { type Actor, commandOf, permissionOf } from "../../../contract";
import type { rerunNodeRefusal } from "../../../graph";
import type { parseRunFlow } from "../../../read";
import { RunRefusal, refuseUnless } from "../../../run-status";
import type { RunFacts, StartHolds, Turns, Walkers } from "../../walk";

export type RerunFromNodePorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state">;
	turns: Pick<Turns, "take">;
	walkers: Pick<Walkers, "send">;
	holds: Pick<StartHolds, "start">;
	flowOf: typeof parseRunFlow;
	rerunNodeRefusal: typeof rerunNodeRefusal;
};

export type RerunFromNode = {
	runId: string;
	spaceId?: string;
	nodeId: string;
	stepId?: string;
	prompt?: string;
	fresh?: boolean;
};

export const rerunFromNode =
	(ports: RerunFromNodePorts) =>
	async (actor: Actor, request: RerunFromNode): Promise<void> => {
		const { facts, turns } = ports;
		const { runId: _, spaceId, ...rerun } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("rerun"),
		});
		if (!walkedHere) {
			const runState = await facts.state(run.id);
			refuseUnless(
				"rerun",
				runState.status,
				false,
				runState.end?.result ?? null,
			);
			const command = commandOf({ kind: "rerun", ...rerun });
			if (command) await ports.walkers.send(run, actor, command);
			return;
		}
		const refusal = ports.rerunNodeRefusal(ports.flowOf(run), rerun.nodeId);
		if (refusal) throw new RunRefusal("unknown-node", refusal);
		await ports.holds.start(run.spaceId, () =>
			turns.take(
				run.id,
				{ kind: "rerun", by: "person", ...rerun },
				{
					check: (runState) => refuseUnless("rerun", runState.status, true),
				},
			),
		);
	};
