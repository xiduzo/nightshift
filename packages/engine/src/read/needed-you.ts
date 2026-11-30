import type { EarlyWake, RunState, StopFact } from "../log";
import { ladderOf } from "./ladder";
import { deriveSteps } from "./run-views";

export const NEEDED_YOU_REASONS = [
	"gate",
	"ask",
	"resumed",
	"stopped",
	"took-over",
] as const;

export type NeededYouReason = (typeof NEEDED_YOU_REASONS)[number];

const QUESTION_LENGTH = 120;

export type NeededYou = {
	reason: NeededYouReason;
	at: number;
	planned: boolean;
	nodeId?: string;
	question?: string;
};

const DAEMON_WAKES: ReadonlySet<string> = new Set(["device-offline", "lease"]);

function personWake(wake: EarlyWake): boolean {
	if (wake.payload.signal !== undefined) return false;
	if (wake.payload.by !== undefined) return wake.payload.by === "person";
	return wake.reason === null || !DAEMON_WAKES.has(wake.reason);
}

function personStop(stop: StopFact, run: RunState): boolean {
	if (stop.by === "daemon" || stop.restart) return false;
	if (stop.afterStep) return true;
	const next = run.resumes.find((resume) => resume.seq > stop.seq);
	return next?.payload.action !== "restart";
}

export function neededYouOf(run: RunState): NeededYou[] {
	const acts: NeededYou[] = [];
	const { fallbacks } = ladderOf(deriveSteps(run));
	for (const step of run.steps.values()) {
		for (const wait of step.gateWaits) {
			if (wait.answeredBy !== "person") continue;
			acts.push({
				reason: wait.ask ? "ask" : "gate",
				at: wait.answeredAt ?? wait.to ?? wait.from,
				planned: !fallbacks.has(step.id),
				nodeId: step.nodeId,
				question: wait.question.slice(0, QUESTION_LENGTH),
			});
		}
	}
	const unplanned = (reason: NeededYouReason, at: number): NeededYou => ({
		reason,
		at,
		planned: false,
	});
	for (const resume of run.resumes) {
		if ((resume.payload.by ?? "person") === "person") {
			acts.push(unplanned("resumed", resume.at));
		}
	}
	for (const wake of run.earlyWakes) {
		if (personWake(wake)) acts.push(unplanned("resumed", wake.at));
	}
	for (const stop of run.stops) {
		if (personStop(stop, run)) acts.push(unplanned("stopped", stop.at));
	}
	for (const taken of run.takeOvers) {
		acts.push(unplanned("took-over", taken.at));
	}
	return acts.sort((a, b) => a.at - b.at);
}
