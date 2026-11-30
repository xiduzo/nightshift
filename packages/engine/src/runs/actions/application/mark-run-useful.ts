import type { Access } from "../../../access";
import { type Actor, commandOf, permissionOf } from "../../../contract";
import { isTestRun } from "../../../run-status";
import type { UsageNotes } from "../../../usage";
import type { RunFacts, Walkers } from "../../walk";

export type MarkRunUsefulPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state" | "append">;
	walkers: Pick<Walkers, "send">;
	usage?: Pick<UsageNotes, "note">;
};

export type MarkRunUseful = {
	runId: string;
	spaceId?: string;
	useful: boolean;
};

export const markRunUseful =
	(ports: MarkRunUsefulPorts) =>
	async (actor: Actor, request: MarkRunUseful): Promise<void> => {
		const { facts, usage } = ports;
		const { runId: _, spaceId, ...fields } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("useful"),
		});
		if (!walkedHere) {
			const command = commandOf({ kind: "useful", ...fields });
			if (command) await ports.walkers.send(run, actor, command);
			return;
		}
		const value = request.useful ? 1 : 0;
		await facts.append({
			type: "Scored",
			runId: run.id,
			stepId: null,
			payload: { score: "useful", value, label: null },
		});
		if (usage && !isTestRun(await facts.state(run.id))) {
			usage.note({ kind: "run-scored", runId: run.id, score: "useful", value });
		}
	};
