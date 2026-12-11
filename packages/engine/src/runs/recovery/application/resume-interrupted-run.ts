import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { NIGHT_SHIFT } from "../../../contract";
import type { RunFacts, StartHolds, Turns } from "../../walk";
import { interruptedReason, resumeFailure } from "../domain/resume-block";
import type { checkResume } from "./check-resume";
import type { OpenWork } from "./ports";

export type ResumeInterruptedRunPorts = {
	stopped(): boolean;
	recovered(): Promise<unknown>;
	openRun: Access["openRun"];
	holds: Pick<StartHolds, "start">;
	facts: Pick<RunFacts, "state">;
	turns: Pick<Turns, "isActive" | "take" | "hold">;
	checkResume: ReturnType<typeof checkResume>;
	openWork: Pick<OpenWork, "notContinued" | "letGo">;
};

export const resumeInterruptedRun = (ports: ResumeInterruptedRunPorts) => {
	const notContinued = async (runId: string, why: string): Promise<void> => {
		console.warn(`[engine] run ${runId} did not continue on its own: ${why}`);
		await ports.turns.hold(runId, async ({ runState, active }) => {
			if (active || runState.status !== "interrupted") return;
			await ports.openWork.notContinued(runId, interruptedReason(why));
			await letGo(ports.openWork, runId);
		});
	};
	const resume = async (runId: string): Promise<void> => {
		if (ports.stopped()) return;
		try {
			await ports.recovered();
			const spaceId = await ports.openRun(NIGHT_SHIFT, { runId }).then(
				({ run }) => run.spaceId,
				(error: unknown) => {
					if (error instanceof Refusal && error.kind === "not-found") {
						return null;
					}
					throw error;
				},
			);
			if (spaceId === null) return;
			await ports.holds.start(
				spaceId,
				async () => {
					if (ports.stopped()) return;
					const runState = await ports.facts.state(runId);
					if (
						ports.turns.isActive(runId) ||
						runState.status !== "interrupted"
					) {
						return;
					}
					const why = await ports.checkResume(runId, runState);
					if (why) {
						await notContinued(runId, why);
						return;
					}
					try {
						await ports.turns.take(
							runId,
							{ kind: "resume", by: "daemon" },
							{ whenFull: "queue", retry: () => void resume(runId) },
						);
					} catch (error) {
						if (ports.stopped()) throw error;
						console.error(`[engine] could not resume run ${runId}`, error);
						await notContinued(runId, resumeFailure(error));
					}
				},
				"wait",
			);
		} catch (error) {
			console.error(`[engine] could not resume run ${runId}`, error);
		}
	};
	return resume;
};

async function letGo(
	openWork: Pick<OpenWork, "letGo">,
	runId: string,
): Promise<void> {
	try {
		await openWork.letGo(runId);
	} catch (error) {
		console.warn(`[engine] could not let go of what run ${runId} holds`, error);
	}
}
