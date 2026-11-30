import type { Access } from "../../../access";
import { type Actor, commandOf, permissionOf } from "../../../contract";
import type { takesPrompt } from "../../../read";
import { RunRefusal, refuseUnless } from "../../../run-status";
import type { RunFacts, StartHolds, Turns, Walkers } from "../../walk";
import { RESUME_ON_ITS_WAY, refusePrompt } from "../domain/action-rules";

export type ResumeRunPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state">;
	turns: Pick<Turns, "take">;
	walkers: Pick<Walkers, "send" | "pending">;
	holds: Pick<StartHolds, "start">;
	takesPrompt: typeof takesPrompt;
};

export type ResumeRun = { runId: string; spaceId?: string; prompt?: string };

export const resumeRun =
	(ports: ResumeRunPorts) =>
	async (actor: Actor, request: ResumeRun): Promise<void> => {
		const { facts, turns, walkers } = ports;
		const { runId: _, spaceId, ...fields } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("resume"),
		});
		if (!walkedHere) {
			const runState = await facts.state(run.id);
			refuseUnless(
				"resume",
				runState.status,
				false,
				runState.end?.result ?? null,
			);
			if ((await walkers.pending(run.id)).includes("run.resume")) {
				throw new RunRefusal("not-now", RESUME_ON_ITS_WAY);
			}
			if (request.prompt !== undefined)
				refusePrompt(ports.takesPrompt(runState));
			const command = commandOf({ kind: "resume", ...fields });
			if (command) await walkers.send(run, actor, command);
			return;
		}
		const { prompt } = request;
		const byCommand = "door" in actor && actor.door === "command";
		await ports.holds.start(run.spaceId, () =>
			turns.take(
				run.id,
				{
					kind: "resume",
					by: "person",
					...(prompt !== undefined ? { prompt } : {}),
				},
				{
					check: (runState) => {
						refuseUnless("resume", runState.status, true, runState.end?.result);
						if (prompt !== undefined && !byCommand)
							refusePrompt(ports.takesPrompt(runState));
					},
				},
			),
		);
	};
