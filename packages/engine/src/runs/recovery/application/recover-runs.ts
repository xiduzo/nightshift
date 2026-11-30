import type { openWork } from "../../../graph";
import type { foldRun } from "../../../log";
import type { Turns } from "../../walk";
import { interruptedReason } from "../domain/resume-block";
import type { checkResume } from "./check-resume";
import type { OpenWork } from "./ports";

export type RecoverRunsPorts = {
	openWork: OpenWork;
	turns: Pick<Turns, "take" | "restore">;
	unread(
		runId: string,
	): Promise<{ why: "older" | "newer" | "invalid"; reason: string } | null>;
	checkResume: ReturnType<typeof checkResume>;
	fold: typeof foldRun;
	whatIsOpen: typeof openWork;
};

export const recoverRuns =
	(ports: RecoverRunsPorts) => async (): Promise<string[]> => {
		const { openWork, turns } = ports;
		await openWork.pruneCheckpoints().catch((error) => {
			console.warn("[engine] could not prune the checkpoints", error);
		});
		const toResume: string[] = [];
		for (const [runId, events] of await openWork.walkedHere()) {
			const runState = ports.fold(events);
			const all = { kind: "interrupted", waits: true } as const;
			if (ports.whatIsOpen(runState, all).endsRun) {
				const unread = await ports.unread(runId);
				const cut = { ...all, waits: unread?.why === "older" };
				if (unread && ports.whatIsOpen(runState, cut).endsRun) {
					await openWork.close(runId, { ...cut, reason: unread.reason });
					await letGo(openWork, runId);
					continue;
				}
			}
			const open = ports.whatIsOpen(runState, { kind: "interrupted" });
			if (
				open.endsRun &&
				open.steps.length > 0 &&
				(await turns.take(runId, { kind: "overdue", graceMs: 0 })).kind ===
					"halted"
			) {
				continue;
			}
			const why = open.endsRun
				? await ports.checkResume(runId, runState)
				: null;
			if (open.endsRun || open.steps.length > 0 || open.sessions.length > 0) {
				await openWork.close(runId, {
					kind: "interrupted",
					reason: interruptedReason(why),
				});
			}
			if (open.endsRun) {
				await turns.take(runId, { kind: "prune" }).catch((error) => {
					console.warn(`[engine] could not prune run ${runId}`, error);
				});
			}
			if (open.endsRun && !why) toResume.push(runId);
			if (open.endsRun && why) await letGo(openWork, runId);
			if (!open.endsRun) turns.restore(runId, runState);
		}
		return toResume;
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
