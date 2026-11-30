import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../../access";
import { inMemoryRunRecords } from "../../../../access/adapters/out/in-memory-run-records";
import { openWork as whatIsOpen } from "../../../../graph";
import {
	type EngineEventType,
	type EnginePayloads,
	foldRun,
	type LoggedEvent,
} from "../../../../log";
import { awaitsWorktree, runWorktree } from "../../../../read";
import { inMemoryRunFacts } from "../../../walk/adapters/out/in-memory-run-facts";
import { inMemoryTurns } from "../../../walk/adapters/out/in-memory-turns";
import { inMemoryWorkplaces } from "./in-memory-workplaces";

export function inMemoryRecoveryPorts() {
	const runs = inMemoryRunRecords();
	const openRun: Access["openRun"] = async (_actor, { runId }) => {
		const run = await runs.find(runId);
		if (!run)
			throw new Refusal("not-found", "Night Shift cannot find this run.");
		return { run, walkedHere: await runs.walkedHere(run) };
	};
	const holds = {
		started: [] as { spaceId: string; when: string | undefined }[],
		start<T>(
			spaceId: string,
			work: () => Promise<T>,
			when?: "refuse" | "wait",
		) {
			holds.started.push({ spaceId, when });
			return work();
		},
	};
	return {
		workplaces: inMemoryWorkplaces(),
		facts: inMemoryRunFacts(),
		turns: inMemoryTurns(),
		runs,
		openRun,
		holds,
		fold: foldRun,
		whatIsOpen,
		worktreeOf: runWorktree,
		awaitsWorktree,
	};
}

export function eventsOf(runId: string) {
	const events: LoggedEvent[] = [];
	const builder = {
		events,
		push<T extends EngineEventType>(
			type: T,
			payload: EnginePayloads[T],
			ids: { stepId?: string; sessionId?: string } = {},
		) {
			events.push({
				seq: events.length + 1,
				runId,
				stepId: ids.stepId ?? null,
				sessionId: ids.sessionId ?? null,
				type,
				payload,
				at: 1_000 + events.length,
			} as LoggedEvent);
			return builder;
		},
		state: () => foldRun(events),
	};
	return builder;
}
