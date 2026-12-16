import { isTestRun, isUsualRun } from "../../../run-status";
import { DAY_MS } from "./clock";
import type {
	AttentionCause,
	FlowAttention,
	FlowLevel,
	FlowSignal,
	FlowWatch,
	SpaceWatch,
	WatchedFlow,
} from "./flow-health-types";
import type { NeededYou, NeededYouReason, RunIn } from "./runs";
import { hasEnded, spreadOf } from "./stats";

export const LEVEL_RUNS = 10;
export const LEVEL_MIN_RUNS = 3;
export const ATTENTION_WEEKS = 12;
const USUAL_RUNS = 20;
const USUAL_MIN_RUNS = 5;
const UNUSUAL_FACTOR = 2;
const NOTHING_RUNS = 3;
const SEVERE_FAILS = 2;

const WEEK_MS = 7 * DAY_MS;

export type WatchRun = {
	id: string;
	createdAt: number;
	endedAt: number | null;
	status: RunIn["status"];
	result: RunIn["result"];
	costUsd: number;
	costKnown: boolean;
	workMs: number;
	acts: readonly NeededYou[];
	usual: boolean;
};

export function workMsOf(run: RunIn, now: number): number {
	const end = run.endedAt ?? now;
	const idle = [
		...run.gates.map((gate) => ({ from: gate.openedAt, to: gate.closedAt })),
		...run.sleeps,
	].reduce((sum, span) => sum + Math.max((span.to ?? end) - span.from, 0), 0);
	return Math.max(end - run.createdAt - idle, 0);
}

export function toWatchRun(run: RunIn, now: number): WatchRun {
	return {
		id: run.id,
		createdAt: run.createdAt,
		endedAt: run.endedAt,
		status: run.status,
		result: run.result,
		costUsd: run.costUsd,
		costKnown: run.costCalls > 0 && run.costMissing === 0,
		workMs: workMsOf(run, now),
		acts: run.neededYou,
		usual: isUsualRun(run),
	};
}

function levelOf(ended: readonly WatchRun[], from = 0): FlowLevel | null {
	const last = ended.slice(from, from + LEVEL_RUNS);
	if (last.length < LEVEL_MIN_RUNS) return null;
	const withPerson = last.filter((run) => run.acts.length > 0).length;
	if (withPerson === 0) return "own";
	return withPerson * 2 > last.length ? "decide" : "check";
}

function levelSince(
	ended: readonly WatchRun[],
): { level: FlowLevel; since: number } | null {
	const level = levelOf(ended);
	const newest = ended[0];
	if (level === null || !newest) return null;
	let since = newest.createdAt;
	for (let from = 1; from < ended.length; from++) {
		if (levelOf(ended, from) !== level) break;
		since = ended[from]?.createdAt ?? since;
	}
	return { level, since };
}

function countActs(acts: readonly NeededYou[]) {
	const planned = acts.filter((act) => act.planned).length;
	return { planned, unplanned: acts.length - planned };
}

function perWeekOf(acts: readonly NeededYou[], now: number): number[] {
	const weeks = Array.from({ length: ATTENTION_WEEKS }, () => 0);
	for (const act of acts) {
		if (act.planned) continue;
		const ago = Math.floor((now - act.at) / WEEK_MS);
		if (ago >= 0 && ago < ATTENTION_WEEKS) {
			weeks[ATTENTION_WEEKS - 1 - ago] =
				(weeks[ATTENTION_WEEKS - 1 - ago] ?? 0) + 1;
		}
	}
	return weeks;
}

function causesOf(acts: readonly NeededYou[]): AttentionCause[] {
	const byKey = new Map<string, AttentionCause & { at: number }>();
	for (const act of acts) {
		const { planned } = act;
		const key = `${act.reason}\n${planned}\n${act.nodeId ?? ""}`;
		const row = byKey.get(key) ?? {
			reason: act.reason as NeededYouReason,
			planned,
			times: 0,
			at: 0,
		};
		row.times += 1;
		if (act.at >= row.at) {
			row.at = act.at;
			if (act.nodeId !== undefined) row.nodeId = act.nodeId;
			if (act.question !== undefined) row.question = act.question;
		}
		byKey.set(key, row);
	}
	return [...byKey.values()]
		.sort((a, b) => Number(a.planned) - Number(b.planned) || b.times - a.times)
		.map(({ at: _at, ...row }) => row);
}

function attentionOf(
	runs: readonly WatchRun[],
	now: number,
	first: number,
): FlowAttention {
	const before = first - (now - first);
	const inRange = runs
		.filter((run) => run.createdAt >= first)
		.flatMap((run) => run.acts);
	const earlier = runs
		.filter((run) => run.createdAt >= before && run.createdAt < first)
		.flatMap((run) => run.acts);
	return {
		...countActs(inRange),
		before: countActs(earlier),
		causes: causesOf(inRange),
		perWeek: perWeekOf(
			runs.flatMap((run) => run.acts),
			now,
		),
	};
}

function unusual(
	last: number,
	before: readonly number[],
): { low: number; high: number } | null {
	const usual = spreadOf(before.slice(0, USUAL_RUNS));
	if (!usual || usual.count < USUAL_MIN_RUNS) return null;
	if (last <= usual.max || last <= usual.median * UNUSUAL_FACTOR) return null;
	return { low: usual.min, high: usual.max };
}

function signalsOf(runs: readonly WatchRun[]): FlowSignal[] {
	const signals: FlowSignal[] = [];
	const ended = runs.filter(hasEnded);
	const finished = ended.filter((run) => run.status === "finished");

	const failedInRow = ended.findIndex((run) => run.status !== "failed");
	const fails = ended.slice(0, failedInRow < 0 ? ended.length : failedInRow);
	const newestFail = fails[0];
	if (newestFail) {
		signals.push({
			kind: "failing",
			severe: fails.length >= SEVERE_FAILS,
			since: fails.at(-1)?.createdAt ?? newestFail.createdAt,
			runId: newestFail.id,
			count: fails.length,
		});
	}

	const doneAt = finished.findIndex((run) => run.result !== "nothing-to-do");
	const nothing = finished.slice(0, doneAt < 0 ? finished.length : doneAt);
	const earlier = finished.slice(nothing.length, nothing.length + USUAL_RUNS);
	const newestNothing = nothing[0];
	if (
		newestNothing &&
		newestFail === undefined &&
		nothing.length >= NOTHING_RUNS &&
		earlier.length >= USUAL_MIN_RUNS &&
		earlier.filter((run) => run.result === "done").length * 2 > earlier.length
	) {
		signals.push({
			kind: "nothing",
			severe: false,
			since: nothing.at(-1)?.createdAt ?? newestNothing.createdAt,
			runId: newestNothing.id,
			count: nothing.length,
		});
	}

	const usual = finished.filter((run) => run.usual);
	const costly = usual.filter((run) => run.costKnown);
	const lastCostly = costly[0];
	const cost =
		lastCostly &&
		unusual(
			lastCostly.costUsd,
			costly.slice(1).map((run) => run.costUsd),
		);
	if (lastCostly && cost) {
		signals.push({
			kind: "cost",
			severe: false,
			since: lastCostly.createdAt,
			runId: lastCostly.id,
			now: lastCostly.costUsd,
			usual: cost,
		});
	}

	const open = runs.find((run) => run.status === "running" && run.usual);
	const lengths = usual.map((run) => run.workMs);
	const slow = open && unusual(open.workMs, lengths);
	const lastFinished = usual[0];
	const long = lastFinished && unusual(lastFinished.workMs, lengths.slice(1));
	if (open && slow) {
		signals.push({
			kind: "slow",
			severe: false,
			since: open.createdAt,
			runId: open.id,
			now: open.workMs,
			usual: slow,
		});
	} else if (lastFinished && long) {
		signals.push({
			kind: "length",
			severe: false,
			since: lastFinished.createdAt,
			runId: lastFinished.id,
			now: lastFinished.workMs,
			usual: long,
		});
	}
	return signals.sort((a, b) => Number(b.severe) - Number(a.severe));
}

export function flowWatch(
	runs: readonly WatchRun[],
	now: number,
	first: number,
): FlowWatch {
	const newestFirst = [...runs].sort((a, b) => b.createdAt - a.createdAt);
	return {
		level: levelSince(newestFirst.filter((run) => hasEnded(run) && run.usual)),
		attention: attentionOf(newestFirst, now, first),
		length: spreadOf(
			newestFirst
				.filter(
					(run) =>
						run.status === "finished" && run.usual && run.createdAt >= first,
				)
				.map((run) => run.workMs),
		),
		signals: signalsOf(newestFirst),
	};
}

export function turnedSevere(
	runs: readonly WatchRun[],
	runId: string,
): FlowSignal | null {
	const ended = runs.find((run) => run.id === runId);
	if (!ended || !hasEnded(ended)) return null;
	const newestFirst = [...runs].sort((a, b) => b.createdAt - a.createdAt);
	const severe = signalsOf(newestFirst).find((signal) => signal.severe);
	if (!severe) return null;
	const before = signalsOf(newestFirst.filter((run) => run.id !== runId));
	return before.some((signal) => signal.severe) ? null : severe;
}

export function watchRunsOf(
	name: string,
	runs: readonly RunIn[],
	now: number,
): WatchRun[] {
	return runs
		.filter((run) => run.flowName === name && !isTestRun(run))
		.map((run) => toWatchRun(run, now));
}

export function spaceWatch(
	runs: readonly RunIn[],
	now: number,
	first: number,
): SpaceWatch {
	const byFlow = new Map<string, RunIn[]>();
	for (const run of runs) {
		if (run.flowName === null || isTestRun(run)) continue;
		const key = `${run.projectId}/${run.flowName}`;
		const ofFlow = byFlow.get(key);
		if (ofFlow) ofFlow.push(run);
		else byFlow.set(key, [run]);
	}
	const levels: Record<FlowLevel, number> = { decide: 0, check: 0, own: 0 };
	const flows: WatchedFlow[] = [];
	const perWeek = Array.from({ length: ATTENTION_WEEKS }, () => 0);
	for (const [key, ofFlow] of byFlow) {
		const newest = ofFlow.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
		const watch = flowWatch(
			ofFlow.map((run) => toWatchRun(run, now)),
			now,
			first,
		);
		if (watch.level) levels[watch.level.level] += 1;
		watch.attention.perWeek.forEach((count, week) => {
			perWeek[week] = (perWeek[week] ?? 0) + count;
		});
		if (watch.signals.length === 0) continue;
		flows.push({
			key,
			projectId: newest.projectId,
			flow: newest.flowName ?? "",
			level: watch.level,
			signals: watch.signals,
			lastAt: newest.createdAt,
		});
	}
	const newestSignal = (flow: WatchedFlow) =>
		Math.max(...flow.signals.map((signal) => signal.since));
	return {
		perWeek,
		levels,
		watched: byFlow.size,
		flows: flows.sort(
			(a, b) =>
				Number(b.signals.some((s) => s.severe)) -
					Number(a.signals.some((s) => s.severe)) ||
				newestSignal(b) - newestSignal(a),
		),
	};
}
