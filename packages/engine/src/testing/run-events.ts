import type { FlowNodeType } from "@nightshift/flows";
import {
	type EngineEventType,
	type EnginePayloads,
	foldRun,
	type LoggedEvent,
	type RunEndReason,
	type RunState,
	type Scope,
	type SessionOutcome,
	type StepOutcome,
} from "../log";
import { type LandedFact, landedFacts } from "../read/landed-facts";
import { type RunTrace, runTrace } from "../read/run-trace";

export function runEvents(runId = "run-1") {
	const events: LoggedEvent[] = [];
	let next = 1000;
	const push = <T extends EngineEventType>(
		type: T,
		payload: EnginePayloads[T],
		ids: { stepId?: string; sessionId?: string } = {},
	) => {
		events.push({
			seq: events.length + 1,
			runId,
			stepId: ids.stepId ?? null,
			sessionId: ids.sessionId ?? null,
			type,
			payload,
			at: next,
		} as LoggedEvent);
		next += 1;
		return builder;
	};
	const builder = {
		events,
		push,
		state: (): RunState => foldRun(events),
		trace: (): RunTrace | null => runTrace(foldRun(events)),
		facts: (spaceId = "space-1", walkerId = "mac"): LandedFact[] =>
			landedFacts(
				events.map((e) => ({
					...e,
					spaceId,
					walkerId,
					walkerSeq: e.seq,
					runId,
				})),
			),
		at(time: number) {
			next = time;
			return builder;
		},
		runStarted: (extra: Partial<EnginePayloads["RunStarted"]> = {}) =>
			push("RunStarted", {
				projectId: "p",
				flowName: "f",
				title: "f",
				start: "worker",
				inputs: {},
				...extra,
			}),
		resumed: (
			nodeId: string,
			stepId: string | null = null,
			extra: Partial<EnginePayloads["RunResumed"]> = {},
		) =>
			push("RunResumed", {
				nodeId,
				stepId,
				prompt: null,
				by: "person",
				...extra,
			}),
		stepStarted: (
			stepId: string,
			nodeId: string,
			visit = 1,
			extra: Partial<EnginePayloads["StepStarted"]> = {},
		) =>
			push(
				"StepStarted",
				{
					nodeId,
					nodeType: nodeTypeFor(nodeId),
					visit,
					transcriptPath: `/t/${stepId}`,
					deviceId: "d1",
					logPath: null,
					...extra,
				},
				{ stepId },
			),
		stepReopened: (stepId: string) =>
			push("StepReopened", { prompt: "go on" }, { stepId }),
		stepEnded: (
			stepId: string,
			outcome: StepOutcome = "pass",
			outputs: EnginePayloads["StepEnded"]["outputs"] = {},
			costUsd?: number | null,
		) =>
			push(
				"StepEnded",
				{
					outcome,
					outputs: { outcome, ...outputs },
					error: null,
					...(costUsd === undefined ? {} : { costUsd }),
				},
				{ stepId },
			),
		gateOpened: (stepId: string, question = "Ship it?", lockScreen = false) =>
			push(
				"GateOpened",
				{
					question,
					choices: [{ name: "approve" }, { name: "reject" }],
					...(lockScreen ? { lockScreen: true as const } : {}),
				},
				{ stepId },
			),
		waitStarted: (
			stepId: string,
			extra: Partial<EnginePayloads["WaitStarted"]> = {},
		) =>
			push(
				"WaitStarted",
				{
					reason: "command",
					until: 9999,
					message: "Tries again",
					since: 0,
					...extra,
				},
				{ stepId },
			),
		waitEnded: (stepId: string) =>
			push("WaitEnded", { early: false }, { stepId }),
		sessionStarted: (
			stepId: string,
			sessionId: string,
			extra: Partial<EnginePayloads["SessionStarted"]> = {},
		) =>
			push(
				"SessionStarted",
				{
					prompt: "p",
					resumeSessionId: null,
					harness: "claude-code",
					...extra,
				},
				{ stepId, sessionId },
			),
		harness: (
			stepId: string,
			sessionId: string,
			harnessSessionId: string,
			model: string | null = null,
		) =>
			push(
				"HarnessSessionAssigned",
				{ harnessSessionId, model },
				{ stepId, sessionId },
			),
		sessionEnded: (
			stepId: string,
			sessionId: string,
			outcome: SessionOutcome = "finished",
			costUsd: number | null = null,
			extra: Partial<EnginePayloads["SessionEnded"]> = {},
		) =>
			push(
				"SessionEnded",
				{
					outcome,
					error: null,
					errorKind: null,
					usage: null,
					costUsd,
					resetAt: null,
					...extra,
				},
				{ stepId, sessionId },
			),
		edge: (edgeId: string, from: string, to: string, scope?: Scope) =>
			push("EdgeTaken", {
				edgeId,
				from,
				to,
				outcome: "pass",
				...(scope ? { scope } : {}),
			}),
		ended: (
			status: EnginePayloads["RunEnded"]["status"],
			reason: string | null = null,
			result?: EnginePayloads["RunEnded"]["result"],
			endReason: RunEndReason = status === "finished"
				? "finished"
				: status === "stopped"
					? "stopped_by_person"
					: "_OTHER",
		) =>
			push("RunEnded", {
				status,
				reason,
				endReason,
				...(result ? { result } : {}),
			}),
	};
	return builder;
}

function nodeTypeFor(nodeId: string): FlowNodeType {
	if (nodeId === "check") return "command";
	if (nodeId === "gate" || nodeId === "decide") return "decision";
	return "agent";
}
