import type { Database } from "@nightshift/db";
import { agentSession, run, step } from "@nightshift/db/schema";
import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { saveMemoryOfStep } from "../../memory";
import { saveKeptOfStep } from "../../variables";
import type { EngineEventType, EnginePayloads, EventInput } from "../events";
import type { EventWrites } from "./append";

export function withImpliedRows<T extends EngineEventType>(
	db: Database,
	input: EventInput<T>,
	writes: EventWrites = {},
): EventWrites {
	const implied = impliedRows(db, input as EventInput<EngineEventType>);
	return {
		before: [...(writes.before ?? []), ...implied.before],
		after: [...(writes.after ?? []), ...implied.after],
	};
}

function impliedRows(
	db: Database,
	input: EventInput<EngineEventType>,
): { before: BatchItem<"sqlite">[]; after: BatchItem<"sqlite">[] } {
	const { runId, stepId, sessionId } = input;
	if (!runId) return { before: [], after: [] };
	const spaceId = sql<string>`(select ${run.spaceId} from ${run} where ${run.id} = ${runId})`;
	switch (input.type) {
		case "StepStarted": {
			if (!stepId) return { before: [], after: [] };
			const payload = input.payload as EnginePayloads["StepStarted"];
			return {
				before: [
					db
						.insert(step)
						.values({
							id: stepId,
							spaceId,
							runId,
							nodeId: payload.nodeId,
							nodeType: payload.nodeType,
							visit: payload.visit,
							transcriptPath: payload.transcriptPath,
							...(payload.deviceId !== undefined
								? { deviceId: payload.deviceId }
								: {}),
						})
						.onConflictDoNothing(),
				],
				after: [],
			};
		}
		case "SessionStarted": {
			if (!stepId || !sessionId) return { before: [], after: [] };
			const payload = input.payload as EnginePayloads["SessionStarted"];
			return {
				before: [
					db
						.insert(agentSession)
						.values({
							id: sessionId,
							spaceId,
							runId,
							stepId,
							prompt: payload.prompt,
						})
						.onConflictDoNothing(),
				],
				after: [],
			};
		}
		case "HarnessSessionAssigned": {
			if (!sessionId) return { before: [], after: [] };
			const payload = input.payload as EnginePayloads["HarnessSessionAssigned"];
			return {
				before: [],
				after: [
					db
						.update(agentSession)
						.set({ harnessSessionId: payload.harnessSessionId })
						.where(eq(agentSession.id, sessionId)),
				],
			};
		}
		case "StepEnded": {
			const payload = input.payload as EnginePayloads["StepEnded"];
			if (!stepId) return { before: [], after: [] };
			return {
				before: [],
				after: [
					...(payload.kept && payload.variables
						? saveKeptOfStep(db, {
								runId,
								stepId,
								flowName: payload.kept.flowName,
								names: payload.kept.names,
								variables: payload.variables,
							})
						: []),
					...(payload.memory
						? saveMemoryOfStep(db, { runId, stepId, memory: payload.memory })
						: []),
				],
			};
		}
		default:
			return { before: [], after: [] };
	}
}
