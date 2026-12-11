import { Refusal, wordsFor } from "@nightshift/refusal";
import { type RunState, runsArriving } from "../../log";
import { ANSWER_DROPPED } from "../../read";
import { ARRIVING, RunRefusal, WALKED_ELSEWHERE } from "../../run-status";
import { CONTINUED } from "./answer-plan";
import { createDrives } from "./drive";
import { NO_HOLDS } from "./holds";
import type { CloseDeps } from "./open-work";
import { createRunnerState, createTurnQueue } from "./run-slots";
import { openThread } from "./thread";
import type { Held, Intent, RunnerDeps, Taken, TakeOptions } from "./turn";
import { createTurns } from "./turns";
import { createSleeps, OFFLINE_LOOK_MINUTES } from "./wake";

const DEFAULT_OVERDUE_SWEEP_MS = 5_000;

export type Runner = ReturnType<typeof createRunner>;

export function createRunner(deps: RunnerDeps) {
	const { db, shared } = deps;
	const { log, bus, recorders } = shared;
	const open = deps.openThread ?? openThread;
	const holds = deps.holds ?? NO_HOLDS;
	const closeDeps: CloseDeps = {
		log,
		bus,
		flowOf: deps.flowOf,
		calledFlowsOf: deps.calledFlowsOf,
		holds,
	};
	const state = createRunnerState();
	const { threads, slots, capQueue } = state;
	const queue = createTurnQueue(state, {
		shared,
		take: (runId, intent, options) => take(runId, intent, options),
	});
	const { outside, walkOf, refuseTurn, inTurn } = queue;

	const sleeps = createSleeps({
		now: shared.now,
		lookMs: OFFLINE_LOOK_MINUTES * shared.minuteMs,
		wake: (runId) =>
			outside(() => {
				take(
					runId,
					{ kind: "wake", early: false },
					{ whenFull: "queue" },
				).catch((error) => {
					console.error(`[engine] could not wake run ${runId}`, error);
				});
			}),
	});

	const sweep = setInterval(
		() => sweepOverdue(),
		deps.overdueSweepMs ?? DEFAULT_OVERDUE_SWEEP_MS,
	);
	sweep.unref?.();

	function dispose(): void {
		clearInterval(sweep);
		sleeps.dispose();
		capQueue.clear();
		threads.clear();
	}
	deps.signal?.addEventListener("abort", dispose, { once: true });

	async function release(): Promise<void> {
		state.released = true;
		capQueue.clear();
		const held = [...slots];
		slots.clear();
		await Promise.all(
			held.map(async ([runId, slot]) => {
				bus.publish(runId, { kind: "status-changed" });
				if (slot === "starting" || slot === "handed") return;
				const settled = slot.thread?.fence.close() ?? Promise.resolve();
				slot.controller.abort();
				await settled;
			}),
		);
		await queue.settleTurns();
		dispose();
	}

	async function arriving(runId: string): Promise<boolean> {
		const here = [await log.walkerId()];
		return (await runsArriving(db, here, [runId])).length > 0;
	}

	const drives = createDrives(state, {
		deps,
		open,
		holds,
		closeDeps,
		queue,
		sleeps,
	});
	const { turnFor } = createTurns(state, {
		deps,
		open,
		queue,
		drives,
		sleeps,
		arriving,
	});

	async function take(
		runId: string,
		intent: Intent,
		options: TakeOptions = {},
	): Promise<Taken> {
		refuseTurn(runId);
		const walk = walkOf(runId);
		if (walk && intent.kind === "answer" && !intent.queued) {
			return queueAnswer(runId, intent, options);
		}
		if (
			walk &&
			(intent.kind === "wake" ||
				(intent.kind === "resume" &&
					(await log.state(runId)).status === "sleeping"))
		) {
			return afterYield(runId, intent, options);
		}
		return inTurn(runId, (turn) => turnFor(runId, intent, options, turn));
	}

	async function queueAnswer(
		runId: string,
		intent: Extract<Intent, { kind: "answer" }>,
		options: TakeOptions,
	): Promise<Taken> {
		const runState = await log.state(runId);
		options.check?.(runState);
		const step = runState.steps.get(intent.stepId);
		if (step?.endedAt === null && step.gate?.queued) {
			throw new RunRefusal("gate-closed", CONTINUED);
		}
		const { stepId, choice, note, data, via } = intent;
		await log.append({
			type: "AnswerQueued",
			runId,
			stepId,
			payload: {
				choice,
				note,
				...(data !== undefined ? { data } : {}),
				...(via ? { via } : {}),
			},
		});
		bus.publish(runId, { kind: "step-changed", stepId });
		passOn(runId, { ...intent, queued: true }, options);
		return { kind: "queued" };
	}

	function passOn(
		runId: string,
		intent: Extract<Intent, { kind: "answer" }>,
		options: TakeOptions,
	): void {
		outside(() => {
			afterYield(runId, intent, options).catch(async (error) => {
				if (state.released) return;
				if (!(error instanceof Refusal)) {
					console.error(`[engine] could not answer run ${runId}`, error);
				}
				try {
					await log.append({
						type: "RunWarned",
						runId,
						stepId: intent.stepId,
						payload: {
							kind: "answer-dropped",
							message: `${ANSWER_DROPPED} ${wordsFor(error)}`,
						},
					});
					bus.publish(runId, { kind: "step-changed", stepId: intent.stepId });
					sleeps.restore(runId, await log.state(runId));
				} catch (failed) {
					console.error(`[engine] could not warn run ${runId}`, failed);
				}
			});
		});
	}

	async function afterYield(
		runId: string,
		intent: Intent,
		options: TakeOptions,
	): Promise<Taken> {
		for (;;) {
			for (let walk = walkOf(runId); walk; walk = walkOf(runId)) {
				walk.yielding = "hand-over";
				await walk.done;
			}
			const taken = await inTurn(runId, async (turn) => {
				if (walkOf(runId)) return null;
				try {
					return await turnFor(runId, intent, options, turn);
				} finally {
					await turnFor(runId, { kind: "go-on" }, {}, turn).catch((error) => {
						if (error instanceof Refusal) return;
						console.error(`[engine] could not drive run ${runId} on`, error);
					});
					if (slots.get(runId) === "handed") {
						slots.delete(runId);
						turn.freed = true;
					}
				}
			});
			if (taken) return taken;
		}
	}

	function restore(runId: string, runState: RunState): void {
		sleeps.restore(runId, runState);
		log
			.state(runId)
			.then((full) => passOnQueued(runId, full))
			.catch((error) => {
				console.error(`[engine] could not read run ${runId}`, error);
			});
	}

	function passOnQueued(runId: string, runState: RunState): void {
		for (const step of runState.steps.values()) {
			const queued = step.endedAt === null ? step.gate?.queued : null;
			if (!queued) continue;
			const { choice, note, data, via } = queued;
			passOn(
				runId,
				{
					kind: "answer",
					stepId: step.id,
					choice,
					note,
					...(data !== undefined ? { data } : {}),
					...(via ? { via } : {}),
					queued: true,
				},
				{
					whenFull: "queue",
					retry: () => {
						log
							.state(runId)
							.then((now) => {
								const still = now.steps.get(step.id);
								if (still?.endedAt !== null || !still.gate?.queued) return;
								passOnQueued(runId, {
									...now,
									steps: new Map([[step.id, still]]),
								});
							})
							.catch((error) => {
								console.error(`[engine] could not read run ${runId}`, error);
							});
					},
				},
			);
		}
	}

	async function hold<T>(
		runId: string,
		fn: (held: Held) => Promise<T>,
		options: { arrival?: boolean } = {},
	): Promise<T> {
		return inTurn(runId, async () => {
			const row = await log.row(runId);
			if (!(await log.walkedHere(row))) {
				throw new RunRefusal("walked-elsewhere", WALKED_ELSEWHERE);
			}
			if (!options.arrival && (await arriving(runId))) {
				throw new RunRefusal("arriving", ARRIVING);
			}
			return fn({
				row,
				runState: await log.state(runId),
				active: slots.has(runId),
			});
		});
	}

	const checking = new Set<string>();
	function sweepOverdue(): void {
		if (state.released) return;
		for (const runId of slots.keys()) {
			if (checking.has(runId)) continue;
			checking.add(runId);
			take(runId, { kind: "overdue", graceMs: shared.minuteMs })
				.catch((error) => {
					console.error(
						`[engine] could not check the time of run ${runId}`,
						error,
					);
				})
				.finally(() => checking.delete(runId));
		}
	}

	return {
		take,
		hold,
		isActive: (runId: string): boolean => slots.has(runId),
		anyActive: (): boolean => slots.size > 0,
		restore,
		forget(runId: string): void {
			threads.delete(runId);
			sleeps.forget(runId);
			capQueue.delete(runId);
		},
		continueTranscriptAfter: recorders.continueAfter,
		release,
		dispose,
	};
}
