import { DEFAULT_GATE_URGENCY, type GateUrgency } from "@nightshift/flows";
import {
	type EngineEventType,
	type LandedRunEvent,
	type RunEnding,
	type RunScore,
	runScore,
	type WaitReason,
} from "../log";

export type LandedChange = "status" | "progress" | "detail" | "spend";

export type LandedFact = {
	spaceId: string;
	runId: string;
	seq: number;
	changes: LandedChange;
} & (
	| {
			kind: "gate-opened";
			stepId: string;
			urgency?: GateUrgency;
	  }
	| {
			kind: "wait-started";
			stepId: string;
			reason: WaitReason;
			deviceName: string | null;
	  }
	| { kind: "wait-ended"; stepId: string }
	| { kind: "step-ended"; stepId: string }
	| { kind: "run-ended"; status: RunEnding }
	| ({ kind: "scored" } & Omit<RunScore, "at">)
	| { kind: "other" }
);

const STATUS_CHANGES: ReadonlySet<EngineEventType> = new Set([
	"RunStarted",
	"RunResumed",
	"RunEnded",
	"GateOpened",
	"AnswerQueued",
	"RunWarned",
	"WaitStarted",
	"WaitEnded",
	"HandedOff",
	"StopRequested",
	"RunTakenOver",
]);

const PROGRESS_CHANGES: ReadonlySet<EngineEventType> = new Set([
	"StepStarted",
	"StepReopened",
	"StepEnded",
	"WalkerMoved",
	"StopAfterStepRequested",
	"StopAfterStepCancelled",
]);

function changeOf(e: LandedRunEvent): LandedChange {
	if (e.type === "SessionUsage") return "spend";
	if (e.type === "StepEnded" && e.payload.outcome === "stopped") {
		return "status";
	}
	if (STATUS_CHANGES.has(e.type)) return "status";
	return PROGRESS_CHANGES.has(e.type) ? "progress" : "detail";
}

export function landedFacts(events: readonly LandedRunEvent[]): LandedFact[] {
	return events.map(landedFact);
}

function landedFact(e: LandedRunEvent): LandedFact {
	const base = {
		spaceId: e.spaceId,
		runId: e.runId,
		seq: e.seq,
		changes: changeOf(e),
	};
	if (e.type === "RunEnded") {
		return { ...base, kind: "run-ended", status: e.payload.status };
	}
	if (e.type === "Scored") {
		const { at: _, ...score } = runScore(e);
		return { ...base, kind: "scored", ...score };
	}
	const stepId = e.stepId;
	if (stepId === null) return { ...base, kind: "other" };
	switch (e.type) {
		case "GateOpened":
			return {
				...base,
				kind: "gate-opened",
				stepId,
				urgency: e.payload.urgency ?? DEFAULT_GATE_URGENCY,
			};
		case "WaitStarted":
			return {
				...base,
				kind: "wait-started",
				stepId,
				reason: e.payload.reason,
				deviceName: e.payload.deviceName || null,
			};
		case "WaitEnded":
			return { ...base, kind: "wait-ended", stepId };
		case "StepEnded":
			return { ...base, kind: "step-ended", stepId };
		default:
			return { ...base, kind: "other" };
	}
}
