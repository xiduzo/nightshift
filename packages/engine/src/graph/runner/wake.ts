import type { JsonValue } from "@nightshift/flows";

import {
	type DerivedStep,
	type ResumedBy,
	type RunBus,
	type RunLog,
	type RunState,
	scopeKey,
} from "../../log";
import { firstDeadline, wakesNext } from "../../read";
import type { Recorder } from "../recorders";
import type { Parked, ResumeValue } from "../state";
import { resumeEach, type ThreadEntry, type ThreadState } from "./thread";

const MAX_TIMER_MS = 2 ** 31 - 1;

export type Wake = {
	early: boolean;
	prompt?: string;
	signal?: string;
	data?: JsonValue;
	by?: ResumedBy;
	stepId?: string;
};

export const OFFLINE_LOOK_MINUTES = 1;

export type WakePlan =
	| { kind: "not-sleeping" }
	| { kind: "too-soon" }
	| { kind: "blocked" }
	| { kind: "wake"; step: Pick<DerivedStep, "id">; entry: ThreadEntry };

export function planWake(
	run: RunState,
	at: ThreadState,
	how: Wake,
	now: number,
): WakePlan {
	if (!asleepIn(run, at)) return { kind: "not-sleeping" };
	const sleeping =
		how.signal !== undefined
			? wakesNext(run, how.signal)
			: how.stepId !== undefined
				? freeWaits(run).find((wait) => wait.stepId === how.stepId)
				: (firstWake(freeWaits(run)) ?? wakesNext(run));
	const step = run.steps.get(sleeping?.stepId ?? "");
	if (!sleeping || !step) return { kind: "not-sleeping" };
	const { until } = sleeping.payload;
	const timer = !how.early && how.signal === undefined;
	if (until === null ? timer : !how.early && now < until) {
		return { kind: "too-soon" };
	}
	const resume: ResumeValue =
		how.signal !== undefined
			? {
					kind: "signal",
					name: how.signal,
					...(how.data !== undefined ? { data: how.data } : {}),
				}
			: {
					kind: "wake",
					early: how.early,
				};
	const asleep = new Set(run.waits.map((wait) => wait.stepId));
	const interrupts = at.kind === "interrupted" ? at.interrupts : [];
	const pick = (value: Parked): ResumeValue | null => {
		if (value.kind !== "wait") return null;
		if (value.stepId === step.id) return resume;
		return asleep.has(value.stepId) ? null : { kind: "wake", early: false };
	};
	if (heldBack(run, step.id)) return { kind: "blocked" };
	const [only] = interrupts.filter(({ value }) => pick(value) !== null);
	if (!only) return { kind: "wake", step, entry: { kind: "continue" } };
	const each = resumeEach(at, pick);
	return {
		kind: "wake",
		step,
		entry: {
			kind: "resume",
			value: pick(only.value) ?? resume,
			...(each ? { each } : {}),
		},
	};
}

function heldBack(run: RunState, stepId: string): boolean {
	const level = scopeKey(run.steps.get(stepId)?.scope ?? null);
	const others = [
		...run.gates.map((gate) => gate.stepId),
		...run.waits.flatMap((wait) => wait.stepId ?? []),
	].filter((id) => id !== stepId);
	return others.some((id) => {
		let at = run.steps.get(id)?.scope ?? null;
		while (at) {
			const caller = run.steps.get(at.parentStepId);
			if (!caller) return false;
			if (scopeKey(caller.scope) === level) return true;
			at = caller.scope;
		}
		return false;
	});
}

function freeWaits(run: RunState): RunState["waits"] {
	return run.waits.filter(
		(wait) => wait.stepId === null || !heldBack(run, wait.stepId),
	);
}

function firstWake(waits: RunState["waits"]): RunState["waits"][number] | null {
	const at = (wait: RunState["waits"][number]) =>
		wait.payload.until ?? Number.POSITIVE_INFINITY;
	return [...waits].sort((a, b) => at(a) - at(b))[0] ?? null;
}

function asleepIn(run: RunState, at: ThreadState): boolean {
	if (at.kind === "fresh" || at.kind === "ended") return false;
	if (run.status === "sleeping") return true;
	return run.status === "waiting" && run.waits.length > 0;
}

export function offlineWaits(run: RunState): RunState["waits"] {
	if (!run.sleep) return [];
	return freeWaits(run).filter(
		(wait) => wait.payload.reason === "device-offline",
	);
}

export type NextTimer = {
	at: number;
	gate: ReturnType<typeof firstDeadline>;
};

export function nextTimer(run: RunState): NextTimer | null {
	const until = run.sleep
		? (firstWake(freeWaits(run))?.payload.until ?? null)
		: null;
	const gate = firstDeadline(run);
	if (gate && (until === null || gate.deadline.at <= until)) {
		return { at: gate.deadline.at, gate };
	}
	return until === null ? null : { at: until, gate: null };
}

export type WakeDeps = {
	log: RunLog;
	bus: RunBus;
	recorders: {
		open(runId: string, stepId: string): Promise<Recorder>;
	};
};

export async function recordWake(
	deps: WakeDeps,
	runId: string,
	plan: Extract<WakePlan, { kind: "wake" }>,
	how: Wake,
): Promise<void> {
	const { step } = plan;
	const signal = how.signal !== undefined ? { signal: how.signal } : {};
	const by =
		how.early && how.signal === undefined && how.by ? { by: how.by } : {};
	await deps.log.append({
		type: "WaitEnded",
		runId,
		stepId: step.id,
		payload: {
			early: how.early,
			...signal,
			...by,
			...(how.prompt !== undefined ? { prompt: how.prompt } : {}),
		},
	});
	const recorder = await deps.recorders.open(runId, step.id);
	try {
		recorder.record(null, { type: "wake", ...signal });
	} finally {
		recorder.close();
	}
	deps.bus.publish(runId, { kind: "step-changed", stepId: step.id });
}

export type SleepDeps = {
	now(): number;
	lookMs: number;
	wake(runId: string): void;
};

export function createSleeps(deps: SleepDeps) {
	const timers = new Map<string, ReturnType<typeof setTimeout>>();
	let disposed = false;

	function dispose(): void {
		disposed = true;
		for (const timer of timers.values()) clearTimeout(timer);
		timers.clear();
	}

	function forget(runId: string): void {
		const timer = timers.get(runId);
		if (timer !== undefined) clearTimeout(timer);
		timers.delete(runId);
	}

	function schedule(runId: string, until: number): void {
		forget(runId);
		if (disposed) return;
		const delay = Math.min(Math.max(0, until - deps.now()), MAX_TIMER_MS);
		const timer = setTimeout(() => {
			timers.delete(runId);
			deps.wake(runId);
		}, delay);
		timer.unref?.();
		timers.set(runId, timer);
	}

	function restore(runId: string, run: RunState): void {
		const next = nextTimer(run)?.at ?? null;
		const look = offlineWaits(run).length > 0 ? deps.now() + deps.lookMs : null;
		const at =
			next !== null && look !== null ? Math.min(next, look) : (next ?? look);
		if (at !== null) schedule(runId, at);
		else forget(runId);
	}

	return { schedule, restore, forget, dispose };
}
