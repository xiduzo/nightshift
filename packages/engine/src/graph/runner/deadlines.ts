import { lastEntryAt, type RunFiles, type RunState } from "../../log";
import { deriveStepClocks } from "../../read";
import { budgetError } from "../step";

export type Overdue = {
	stepId: string;
	nodeId: string;
	reason: "timeout" | "idle";
	error: string;
};

export async function findOverdue(
	run: RunState,
	clock: { now: number; graceMs: number; minuteMs: number },
	files: RunFiles,
): Promise<Overdue | null> {
	let found: { at: number; overdue: Overdue } | null = null;
	for (const { step, timeoutMs, idleMs, since } of deriveStepClocks(run)) {
		const limits: {
			reason: Overdue["reason"];
			ms: number;
			at: number;
		}[] = [];
		if (timeoutMs !== null) {
			limits.push({ reason: "timeout", ms: timeoutMs, at: since + timeoutMs });
		}
		if (idleMs !== null && clock.now >= since + idleMs + clock.graceMs) {
			const active = Math.max(
				since,
				...step.sessions.map((session) => session.endedAt ?? session.startedAt),
				(await lastEntryAt(
					files.transcriptToRead(step.id, step.transcriptPath),
				)) ?? since,
			);
			limits.push({ reason: "idle", ms: idleMs, at: active + idleMs });
		}
		for (const { reason, ms, at } of limits) {
			if (clock.now < at + clock.graceMs) continue;
			if (found && found.at <= at) continue;
			found = {
				at,
				overdue: {
					stepId: step.id,
					nodeId: step.nodeId,
					reason,
					error: budgetError(reason, Math.round(ms / clock.minuteMs)),
				},
			};
		}
	}
	return found?.overdue ?? null;
}
