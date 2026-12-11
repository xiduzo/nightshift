import type { RunRow, RunState } from "../../log";
import { deriveSteps } from "../../read";
import {
	ARRIVING,
	RunRefusal,
	type RunStatus,
	WALKED_ELSEWHERE,
} from "../../run-status";
import { prepareRun } from "../step";
import { type AnswerPlan, CONTINUED, planAnswer } from "./answer-plan";
import { findOverdue } from "./deadlines";
import type { Drives } from "./drive";
import type { ReentryRequest } from "./reentry";
import type { RunnerState, TurnQueue, TurnState } from "./run-slots";
import { inputOf, type openThread } from "./thread";
import {
	type Intent,
	RestartTooLate,
	type RunnerDeps,
	type Taken,
	type TakeOptions,
} from "./turn";
import {
	type createSleeps,
	nextTimer,
	offlineWaits,
	planWake,
	recordWake,
	type Wake,
} from "./wake";

const DRIVING: Taken = { kind: "driving" };
const CANNOT_WAKE =
	"Night Shift could not wake this run. Stop the run, then resume it.";
const GATE_FIRST =
	"Answer the Gate in the Subflow beside this step first. Then try again.";

const HALTED: Taken = { kind: "halted" };
const QUEUED: Taken = { kind: "queued" };
const UNCHANGED: Taken = { kind: "unchanged" };

const isGoing = (status: RunStatus) =>
	status === "running" || status === "waiting" || status === "sleeping";

export function createTurns(
	state: RunnerState,
	parts: {
		deps: RunnerDeps;
		open: typeof openThread;
		queue: Pick<TurnQueue, "reserve" | "walkOf">;
		drives: Drives;
		sleeps: ReturnType<typeof createSleeps>;
		arriving: (runId: string) => Promise<boolean>;
	},
) {
	const { deps, open, drives, sleeps, arriving } = parts;
	const { reserve, walkOf } = parts.queue;
	const {
		closeWork,
		drive,
		halt,
		pruneThread,
		reenter,
		takeFromDrive,
		threadOf,
		untilGateClosed,
	} = drives;
	const { shared } = deps;
	const { log, bus, recorders } = shared;
	const { threads, slots } = state;

	async function startTurn(
		runId: string,
		intent: Extract<Intent, { kind: "start" }>,
	): Promise<Taken> {
		reserve(runId, intent, {});
		const { row, inputs, stopAt, dueAt } = await intent.prepare();
		drive(row, inputOf({ kind: "start", inputs, stopAt, dueAt }), prepareRun);
		return DRIVING;
	}

	async function answerTurn(
		row: RunRow,
		intent: Extract<Intent, { kind: "answer" }>,
		options: TakeOptions,
	): Promise<Taken> {
		const runState = await log.state(row.id);
		const step = runState.steps.get(intent.stepId);
		if (!intent.queued && step?.endedAt === null && step.gate?.queued) {
			throw new RunRefusal("gate-closed", CONTINUED);
		}
		const snapshot = await threadOf(row).snapshot();
		const plan = planAnswer(snapshot, runState, intent, {
			afterPreDrive: false,
		});
		if (plan.kind !== "pre-drive") return answerBy(row, intent, options, plan);
		if (!reserve(row.id, intent, options)) return QUEUED;
		drive(row, inputOf({ kind: "continue" }));
		const pre = walkOf(row.id);
		if (pre) pre.yielding = "park";
		await pre?.done;
		const after = await threadOf(row).snapshot();
		return answerBy(
			row,
			intent,
			options,
			planAnswer(after, await log.state(row.id), intent, {
				afterPreDrive: true,
			}),
		);
	}

	async function answerBy(
		row: RunRow,
		intent: Extract<Intent, { kind: "answer" }>,
		options: TakeOptions,
		plan: Exclude<AnswerPlan, { kind: "pre-drive" }>,
	): Promise<Taken> {
		if (plan.kind === "refuse") {
			throw new RunRefusal("gate-closed", plan.words);
		}
		if (!reserve(row.id, intent, options)) return QUEUED;
		if (plan.kind === "resume") sleeps.forget(row.id);
		const asked =
			(await log.state(row.id)).steps.get(intent.stepId)?.gate?.openedSeq ?? 0;
		drive(
			row,
			inputOf(
				plan.kind === "resume"
					? {
							kind: "resume",
							value: plan.value,
							...(plan.each ? { each: plan.each } : {}),
						}
					: { kind: "continue" },
			),
		);
		await untilGateClosed(row.id, intent.stepId, asked);
		return DRIVING;
	}

	async function backOnline(
		row: RunRow,
		runState: RunState,
	): Promise<string | null> {
		for (const wait of offlineWaits(runState)) {
			const { deviceId } = wait.payload;
			if (wait.stepId === null || deviceId === undefined) continue;
			const online = await shared.placement
				.deviceById(deviceId, row)
				.state()
				.then(
					(state) => state.online,
					() => false,
				);
			if (online) return wait.stepId;
		}
		return null;
	}

	async function timerTurn(
		row: RunRow,
		runState: RunState,
		intent: Extract<Intent, { kind: "wake" }>,
		options: TakeOptions,
	): Promise<Taken> {
		const next = nextTimer(runState);
		if (!next) return UNCHANGED;
		if (shared.now() < next.at) {
			sleeps.restore(row.id, runState);
			return UNCHANGED;
		}
		if (!next.gate) return wakeTurn(row, runState, intent, intent, options);
		if (runState.steps.get(next.gate.stepId)?.gate?.queued) return UNCHANGED;
		return answerTurn(
			row,
			{
				kind: "answer",
				stepId: next.gate.stepId,
				choice: next.gate.deadline.choose,
				note: "",
				byDeadline: true,
			},
			options,
		);
	}

	async function wakeTurn(
		row: RunRow,
		runState: RunState,
		intent: Intent,
		how: Wake,
		options: TakeOptions,
	): Promise<Taken> {
		const runId = row.id;
		const at = await threadOf(row).state();
		const plan = planWake(runState, at, how, shared.now());
		if (plan.kind === "not-sleeping") {
			if (intent.kind === "resume" && how.by === "person") {
				throw new RunRefusal("not-now", CANNOT_WAKE);
			}
			return UNCHANGED;
		}
		if (plan.kind === "too-soon") {
			sleeps.restore(runId, runState);
			return UNCHANGED;
		}
		if (plan.kind === "blocked") {
			if (how.early && how.by !== "daemon") {
				throw new RunRefusal("not-now", GATE_FIRST);
			}
			sleeps.restore(runId, runState);
			return UNCHANGED;
		}
		sleeps.forget(runId);
		if (!reserve(runId, intent, options)) return QUEUED;
		await recordWake({ log, bus, recorders }, runId, plan, how);
		drive(row, inputOf(plan.entry));
		return DRIVING;
	}

	async function reenterTurn(
		row: RunRow,
		intent: Intent,
		request: ReentryRequest,
		options: TakeOptions,
	): Promise<Taken> {
		if (!reserve(row.id, intent, options)) return QUEUED;
		await reenter(row, request);
		return DRIVING;
	}

	async function restartTurn(
		row: RunRow,
		intent: Extract<Intent, { kind: "restart" }>,
		turn: TurnState,
	): Promise<Taken> {
		const runId = row.id;
		const walk = walkOf(runId);
		if (walk) await takeFromDrive(runId, walk, { keepSlot: true });
		else reserve(runId, intent, {});
		turn.freed = true;
		const runState = await log.state(runId);
		const status = runState.status;
		if (!isGoing(status)) throw new RestartTooLate(status);
		if (walk && deriveSteps(runState).every((s) => s.endedAt !== null)) {
			drive(row, inputOf({ kind: "continue" }));
			throw new RestartTooLate(status);
		}
		await log.append({
			type: "StopRequested",
			runId,
			payload: { by: intent.by, restart: true },
		});
		await closeWork(row, { kind: "stopped" });
		await reenter(row, {
			kind: "resume",
			by: intent.by,
			action: "restart",
			...(intent.prompt !== undefined ? { prompt: intent.prompt } : {}),
		});
		return DRIVING;
	}

	async function stopTurn(
		row: RunRow,
		intent: Extract<Intent, { kind: "stop" }>,
		turn: TurnState,
	): Promise<Taken> {
		const runId = row.id;
		const walk = walkOf(runId);
		if (walk) {
			await takeFromDrive(runId, walk);
			turn.freed = true;
		}
		const status = (await log.state(runId)).status;
		if (!walk && !isGoing(status)) return UNCHANGED;
		await log.append({
			type: "StopRequested",
			runId,
			payload: { by: intent.by },
		});
		if (!isGoing(status)) return UNCHANGED;
		await halt(row, { kind: "stopped" });
		return HALTED;
	}

	async function overdueTurn(
		row: RunRow,
		runState: RunState,
		graceMs: number,
		turn: TurnState,
	): Promise<Taken> {
		const runId = row.id;
		if (runState.status !== "running") return UNCHANGED;
		const overdue = await findOverdue(
			runState,
			{ now: shared.now(), graceMs, minuteMs: shared.minuteMs },
			log.files(runId),
		);
		if (!overdue) return UNCHANGED;
		const walk = walkOf(runId);
		if (walk) {
			await takeFromDrive(runId, walk);
			turn.freed = true;
		}
		await halt(row, { kind: "overdue", ...overdue });
		return HALTED;
	}

	async function goOnTurn(row: RunRow, runState: RunState): Promise<Taken> {
		const slot = slots.get(row.id);
		if (slot !== undefined && slot !== "handed") return UNCHANGED;
		if (runState.status !== "waiting" && runState.status !== "sleeping") {
			return UNCHANGED;
		}
		const { state: at, endedTasks, answered } = await threadOf(row).snapshot();
		if (at.kind !== "interrupted") return UNCHANGED;
		if (endedTasks.length === 0 && answered.length === 0) return UNCHANGED;
		if (!reserve(row.id, { kind: "go-on" }, {})) return QUEUED;
		drive(row, inputOf({ kind: "continue" }));
		return DRIVING;
	}

	async function turnFor(
		runId: string,
		intent: Intent,
		options: TakeOptions,
		turn: TurnState,
	): Promise<Taken> {
		if (intent.kind === "start") return startTurn(runId, intent);
		const row = await log.row(runId);
		if (!(await log.walkedHere(row))) {
			if (
				intent.kind === "overdue" ||
				intent.kind === "prune" ||
				intent.kind === "go-on"
			) {
				return UNCHANGED;
			}
			throw new RunRefusal("walked-elsewhere", WALKED_ELSEWHERE);
		}
		if (!slots.has(runId) && (await arriving(runId))) {
			if (
				intent.kind === "overdue" ||
				intent.kind === "prune" ||
				intent.kind === "go-on"
			) {
				return UNCHANGED;
			}
			throw new RunRefusal("arriving", ARRIVING);
		}
		if (intent.kind === "prune") {
			await pruneThread(() => threads.get(runId) ?? open(row, deps), runId);
			return UNCHANGED;
		}
		const runState = await log.state(runId);
		options.check?.(runState);
		switch (intent.kind) {
			case "answer":
				return answerTurn(row, intent, options);
			case "wake": {
				if (intent.early) {
					return wakeTurn(row, runState, intent, intent, options);
				}
				const back =
					intent.signal === undefined ? await backOnline(row, runState) : null;
				if (back !== null) {
					return wakeTurn(
						row,
						runState,
						intent,
						{ early: true, by: "daemon", stepId: back },
						options,
					);
				}
				if (runState.status === "waiting") {
					return timerTurn(row, runState, intent, options);
				}
				return wakeTurn(row, runState, intent, intent, options);
			}
			case "resume": {
				const { kind: _, ...request } = intent;
				if (runState.status === "sleeping") {
					const prompt = request.prompt;
					return wakeTurn(
						row,
						runState,
						intent,
						{
							early: true,
							by: request.by,
							...(prompt !== undefined ? { prompt } : {}),
						},
						options,
					);
				}
				return reenterTurn(
					row,
					intent,
					{ kind: "resume", ...request },
					options,
				);
			}
			case "rerun": {
				const { kind: _, ...request } = intent;
				return reenterTurn(row, intent, { kind: "rerun", ...request }, options);
			}
			case "restart":
				return restartTurn(row, intent, turn);
			case "stop":
				return stopTurn(row, intent, turn);
			case "overdue":
				return overdueTurn(row, runState, intent.graceMs, turn);
			case "go-on":
				return goOnTurn(row, runState);
		}
	}

	return { turnFor };
}
