import { Refusal, wordsFor } from "@nightshift/refusal";
import type { RunEnding, RunEndReason, RunLog, RunRow } from "../../log";
import type { RunResult } from "../../run-status";
import { FencedError } from "../checkpoints";
import type { RunEvent } from "../state";
import { letGo, type RunHolds } from "./holds";
import { type CloseDeps, type CutShort, closeOpenWork } from "./open-work";
import { planReentry, type ReentryRequest } from "./reentry";
import type { RunnerState, TurnQueue, Walk } from "./run-slots";
import {
	endingOf,
	inputOf,
	type openThread,
	type StreamInput,
	type Thread,
} from "./thread";
import { ENGINE_FAILED, RELEASED, type RunnerDeps } from "./turn";
import type { createSleeps } from "./wake";

export type Drives = ReturnType<typeof createDrives>;

export type PrepareRun = (ctx: Thread["ctx"]) => Promise<string | null>;

export function createDrives(
	state: RunnerState,
	parts: {
		deps: RunnerDeps;
		open: typeof openThread;
		holds: RunHolds;
		closeDeps: CloseDeps;
		queue: Pick<TurnQueue, "outside" | "slotFreed">;
		sleeps: ReturnType<typeof createSleeps>;
	},
) {
	const { deps, open, holds, closeDeps, sleeps } = parts;
	const { outside, slotFreed } = parts.queue;
	const { shared } = deps;
	const { log, bus } = shared;
	const { threads, slots } = state;

	function threadOf(row: RunRow): Thread {
		const cached = threads.get(row.id);
		if (cached) return cached;
		const thread = open(row, deps);
		threads.set(row.id, thread);
		return thread;
	}

	async function endRun(
		writer: RunLog,
		runId: string,
		status: RunEnding,
		reason: string | null,
		endReason: RunEndReason,
		more: { result?: RunResult; node?: string } = {},
	): Promise<void> {
		try {
			await writer.append({
				type: "RunEnded",
				runId,
				payload: {
					status,
					reason,
					endReason,
					...(more.node !== undefined ? { node: more.node } : {}),
					...(more.result ? { result: more.result } : {}),
				},
			});
			await letGo(holds, runId, status);
		} catch (error) {
			if (error instanceof FencedError) return;
			console.error(`[engine] could not record the end of run ${runId}`, error);
		}
	}

	function drive(row: RunRow, input: StreamInput, prepare?: PrepareRun): void {
		if (state.released) throw new Refusal("unavailable", RELEASED);
		const runId = row.id;
		const walk: Walk = {
			controller: new AbortController(),
			done: Promise.resolve(),
			thread: null,
			yielding: false,
		};
		slots.set(runId, walk);
		bus.publish(runId, { kind: "status-changed" });
		walk.done = outside(() =>
			driveThread(row, walk, input, prepare).finally(() => {
				if (
					walk.yielding === "hand-over" &&
					slots.get(runId) === walk &&
					!state.released
				) {
					slots.set(runId, "handed");
					bus.publish(runId, { kind: "status-changed" });
					return;
				}
				if (slots.get(runId) === walk) slots.delete(runId);
				slotFreed(runId);
			}),
		);
	}

	async function driveThread(
		row: RunRow,
		walk: Walk,
		input: StreamInput,
		prepare?: PrepareRun,
	): Promise<void> {
		const runId = row.id;
		let thread: Thread | undefined;
		try {
			thread = threadOf(row);
			walk.thread = thread;
			const ready = thread;
			const problem = prepare
				? await ready.fence.write(() => prepare(ready.ctx))
				: null;
			if (thread.fence.closed) return;
			if (problem !== null) {
				dropThread(runId, thread);
				await endRun(thread.ctx.log, runId, "failed", problem, "_OTHER");
				return;
			}
			const outcome = await thread.drive(input, {
				controller: walk.controller,
				onEvent: (event) => onCustom(runId, event),
				shouldYield: () => walk.yielding !== false,
			});
			if (outcome.kind === "parked") {
				sleeps.restore(runId, await log.state(runId));
			}
			const ending = endingOf(outcome);
			if (!ending) {
				if (outcome.kind === "parked") void pruneThread(thread, runId);
				return;
			}
			dropThread(runId, thread);
			await pruneThread(thread, runId);
			await endRun(
				thread.ctx.log,
				runId,
				ending.status,
				ending.reason,
				ending.endReason,
				{
					...(ending.result ? { result: ending.result } : {}),
					...(ending.node !== undefined ? { node: ending.node } : {}),
				},
			);
		} catch (error) {
			if (thread?.fence.closed) return;
			console.error(`[engine] the walk of run ${runId} failed`, error);
			if (thread) await pruneThread(thread, runId);
			await endRun(
				thread?.ctx.log ?? log,
				runId,
				"failed",
				error instanceof Refusal ? error.message : ENGINE_FAILED,
				"_OTHER",
			);
		}
	}

	function dropThread(runId: string, thread: Thread): void {
		if (threads.get(runId) === thread) threads.delete(runId);
	}

	async function pruneThread(
		thread: Thread | (() => Thread),
		runId: string,
	): Promise<void> {
		try {
			await (typeof thread === "function" ? thread() : thread).prune();
		} catch (error) {
			if (error instanceof FencedError) return;
			console.error(
				`[engine] could not prune the checkpoints of run ${runId}`,
				error,
			);
		}
	}

	function onCustom(runId: string, event: RunEvent): void {
		if (event.type === "step-started" || event.type === "step-ended") {
			bus.publish(runId, { kind: "status-changed" });
		}
	}

	async function takeFromDrive(
		runId: string,
		walk: Walk,
		options: { keepSlot?: boolean } = {},
	): Promise<void> {
		const settled = walk.thread?.fence.close() ?? Promise.resolve();
		if (slots.get(runId) === walk) {
			if (options.keepSlot) slots.set(runId, "starting");
			else slots.delete(runId);
		}
		if (walk.thread) dropThread(runId, walk.thread);
		walk.controller.abort();
		await settled;
	}

	async function closeWork(row: RunRow, cut: CutShort): Promise<void> {
		sleeps.forget(row.id);
		await closeOpenWork(closeDeps, row.id, cut);
		await pruneThread(() => threadOf(row), row.id);
	}

	async function halt(row: RunRow, cut: CutShort): Promise<void> {
		await closeWork(row, cut);
		threads.delete(row.id);
	}

	function untilGateClosed(
		runId: string,
		stepId: string,
		askedSeq: number,
	): Promise<void> {
		return new Promise<void>((resolve) => {
			let settled = false;
			const unsubscribe = bus.subscribe(runId, () => void look());
			async function look(): Promise<void> {
				if (settled) return;
				const runState = await log.state(runId);
				if (settled) return;
				const step = runState.steps.get(stepId);
				const closed =
					!step || step.endedAt !== null || step.openedSeq > askedSeq;
				if (closed || !slots.has(runId)) {
					settled = true;
					unsubscribe();
					resolve();
				}
			}
			void look();
		});
	}

	async function reenter(row: RunRow, request: ReentryRequest): Promise<void> {
		const runId = row.id;
		const thread = threadOf(row);
		const plan = planReentry({
			flow: deps.flowOf(row),
			run: await log.state(runId),
			thread: await thread.snapshot(),
			request,
			now: shared.now(),
		});
		if (state.released) throw new Refusal("unavailable", RELEASED);
		await holds.resuming(row, await log.state(runId), {
			nodeId: plan.resumed.nodeId,
			scope: plan.resumed.scope ?? null,
		});
		await log.append({ type: "RunResumed", runId, payload: plan.resumed });
		try {
			if (plan.clearTasks) await thread.clearTasks();
			drive(row, inputOf(plan.entry));
		} catch (error) {
			if (state.released) throw error;
			if (!(error instanceof Refusal)) {
				console.error(`[engine] run ${runId} could not start again`, error);
			}
			const reason = `The run could not start again. ${wordsFor(error)}`;
			await log.append({
				type: "RunEnded",
				runId,
				payload: {
					status: "failed",
					reason,
					endReason: "_OTHER",
				},
			});
			await letGo(holds, runId, "failed");
			throw error;
		}
	}

	return {
		threadOf,
		drive,
		pruneThread,
		takeFromDrive,
		closeWork,
		halt,
		untilGateClosed,
		reenter,
	};
}
