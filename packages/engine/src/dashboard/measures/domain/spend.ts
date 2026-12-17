import { isTestRun, isUsualRun } from "../../../run-status";
import { type DayStarts, lastDays, wall } from "./clock";
import { costlyLimit, usualEnergy } from "./energy-compare";
import { DAY_RANGES, type DayRange, type Spread } from "./measure-types";
import type { RunIn } from "./runs";
import {
	cleanerOf,
	energyOf,
	energySaved,
	measuredOf,
	spendEnergy,
} from "./spend-energy";
import { extraOver, scoreOf } from "./spend-predict";
import {
	type AnswerCostIn,
	type CostSteadiness,
	HELP_AGENTS,
	type HelpSpend,
	type SavingKind,
	type SpaceSpend,
	type SpendDays,
	type SpendFlow,
	type SpendSaving,
} from "./spend-types";
import { didWork, hasEnded, reportedTokens, spreadOf } from "./stats";
import { workMsOf } from "./watch";

const STEADINESS_MIN_RUNS = 3;
const STEADY_SHARE = 0.2;
const STEADY_MAX = 2;
const UNSTEADY_Q3 = 2;
const UNSTEADY_MAX = 4;
const NOTHING_MIN_RUNS = 2;

type Placed = { run: RunIn; day: number };

export function steadinessOf(usual: Spread | null): CostSteadiness | null {
	if (!usual || usual.count < STEADINESS_MIN_RUNS || usual.median <= 0) {
		return null;
	}
	const one = usual.median;
	if (usual.q3 > one * UNSTEADY_Q3 || usual.max > one * UNSTEADY_MAX) {
		return "unsteady";
	}
	return usual.q1 >= one * (1 - STEADY_SHARE) &&
		usual.q3 <= one * (1 + STEADY_SHARE) &&
		usual.max <= one * STEADY_MAX
		? "steady"
		: "varies";
}

function nodeCosts(
	run: RunIn,
): Map<string, { nodeId: string; via?: string; cost: number; landed: number }> {
	const nodes = new Map<
		string,
		{ nodeId: string; via?: string; cost: number; landed: number }
	>();
	for (const row of run.metrics.ladder ?? []) {
		const key = `${row.via ?? ""}/${row.nodeId}`;
		const node = nodes.get(key) ?? {
			nodeId: row.nodeId,
			...(row.via !== undefined ? { via: row.via } : {}),
			cost: 0,
			landed: 0,
		};
		node.cost += row.costUsd;
		node.landed += row.landed;
		nodes.set(key, node);
	}
	return nodes;
}

type StepTally = {
	key: string;
	nodeId: string;
	via?: string;
	perRun: number;
	most: number;
	timesPerRun: number;
	total: number;
	landed: number;
};

function stepTallies(runs: readonly RunIn[]): Map<string, StepTally> {
	const steps = new Map<string, StepTally>();
	for (const run of runs) {
		for (const [key, node] of nodeCosts(run)) {
			const step = steps.get(key) ?? {
				key,
				nodeId: node.nodeId,
				...(node.via !== undefined ? { via: node.via } : {}),
				perRun: 0,
				most: 0,
				timesPerRun: 0,
				total: 0,
				landed: 0,
			};
			step.total += node.cost;
			step.landed += node.landed;
			step.most = Math.max(step.most, node.cost);
			steps.set(key, step);
		}
	}
	for (const step of steps.values()) {
		step.perRun = step.total / runs.length;
		step.timesPerRun = step.landed / runs.length;
	}
	return steps;
}

function costlyStep(
	costly: readonly RunIn[],
	others: readonly RunIn[],
): SpendSaving["step"] {
	const usual = stepTallies(others);
	let top: { step: StepTally; extra: number } | undefined;
	for (const step of stepTallies(costly).values()) {
		const extra = step.perRun - (usual.get(step.key)?.perRun ?? 0);
		if (extra > 0 && (top === undefined || extra > top.extra)) {
			top = { step, extra };
		}
	}
	if (!top) return undefined;
	const { nodeId, via } = top.step;
	return { nodeId, ...(via !== undefined ? { via } : {}) };
}

function flowSpend(
	projectId: string,
	flow: string,
	placed: readonly Placed[],
	now: number,
): { row: SpendFlow; savings: SpendSaving[]; saved: Map<string, number> } {
	const all = placed.map(({ run }) => run);
	const own = all.filter((run) => !isTestRun(run));
	const finished = own.filter((run) => run.status === "finished");
	const usualRuns = finished.filter(isUsualRun);
	const working = usualRuns.filter(didWork);
	const checks = usualRuns.filter((run) => !didWork(run));
	const known = working.filter(
		(run) => run.costCalls > 0 && run.costMissing === 0,
	);
	const usual = spreadOf(known.map((run) => run.costUsd));
	const time = spreadOf(working.map((run) => workMsOf(run, now)));
	const tokens = spreadOf(
		working.flatMap((run) => {
			const count = reportedTokens(run);
			return count === null || count <= 0 ? [] : [count];
		}),
	);
	const energy = usualEnergy(working.map((run) => run.energy?.wh));
	const energyWh = energyOf(all);
	const measuredWh = measuredOf(all);
	const steady = {
		time: steadinessOf(time),
		tokens: steadinessOf(tokens),
		energy: steadinessOf(energy),
	};

	const unfinished = own.filter(
		(run) => hasEnded(run) && run.status !== "finished" && run.costUsd > 0,
	);
	const idle = finished.filter(
		(run) => run.result === "nothing-to-do" && run.costUsd > 0,
	);
	const nothing = idle.length >= NOTHING_MIN_RUNS ? idle : [];
	const one = usual?.median ?? 0;
	const limit = costlyLimit(usual);
	const costly =
		limit === null ? [] : known.filter((run) => run.costUsd > limit);

	const saved = new Map<string, number>();
	const savings: SpendSaving[] = [];
	const add = (
		kind: SavingKind,
		runs: readonly RunIn[],
		saves: (run: RunIn) => number,
		ms: number,
		step?: SpendSaving["step"],
	) => {
		const newest = runs.reduce<RunIn | undefined>(
			(last, run) =>
				last === undefined || run.createdAt > last.createdAt ? run : last,
			undefined,
		);
		if (!newest) return;
		for (const run of runs) saved.set(run.id, saves(run));
		savings.push({
			key: `${projectId}/${flow}/${kind}`,
			kind,
			projectId,
			flow,
			saves: runs.reduce((sum, run) => sum + saves(run), 0),
			runs: runs.length,
			of: own.length,
			runId: newest.id,
			energyWh: energySaved(kind, runs, finished),
			ms: Math.round(ms),
			...(step ? { step } : {}),
		});
	};
	const workOf = (runs: readonly RunIn[]) =>
		runs.reduce((sum, run) => sum + workMsOf(run, now), 0);
	add("unfinished", unfinished, (run) => run.costUsd, workOf(unfinished));
	add("nothing", nothing, (run) => run.costUsd, workOf(nothing));
	add(
		"costly",
		costly,
		(run) => run.costUsd - one,
		extraOver(
			costly.map((run) => workMsOf(run, now)),
			time,
		),
		costlyStep(
			costly,
			known.filter((run) => !costly.includes(run)),
		),
	);

	return {
		row: {
			key: `${projectId}/${flow}`,
			projectId,
			flow,
			runs: all.length,
			spent: all.reduce((sum, run) => sum + run.costUsd, 0),
			usual,
			time,
			tokens,
			energy,
			nothing: {
				runs: checks.length,
				time: spreadOf(checks.map((run) => workMsOf(run, now))),
			},
			steady,
			score: scoreOf(steady, energyWh !== null && measuredWh >= energyWh),
			saves: savings.reduce((sum, saving) => sum + saving.saves, 0),
			savesWh: sumKnown(savings.map((saving) => saving.energyWh)),
			energyWh,
			measuredWh,
			cleaner: cleanerOf(all),
		},
		savings,
		saved,
	};
}

function sumKnown(values: readonly (number | null)[]): number | null {
	const known = values.filter((value): value is number => value !== null);
	return known.length === 0 ? null : known.reduce((sum, wh) => sum + wh, 0);
}

export function helpSpend(answers: readonly AnswerCostIn[]): HelpSpend {
	const agents = HELP_AGENTS.map((agent) => {
		const own = answers.filter((answer) => answer.agent === agent);
		return {
			agent,
			answers: own.length,
			costUsd: own.reduce((sum, answer) => sum + (answer.costUsd ?? 0), 0),
		};
	}).filter((agent) => agent.answers > 0);
	return {
		total: agents.reduce((sum, agent) => sum + agent.costUsd, 0),
		answers: answers.length,
		unknown: answers.filter((answer) => answer.costUsd === null).length,
		agents: agents.sort((a, b) => b.costUsd - a.costUsd),
	};
}

function spendDays(
	range: DayRange,
	runs: readonly Placed[],
	help: readonly AnswerCostIn[],
	now: number,
	timeZone: string,
): SpendDays {
	const days = lastDays(range, now, timeZone);
	const first = days[0] ?? 0;
	const inRange = runs.filter(({ day }) => day >= first);
	const total = (of: readonly Placed[]) =>
		of.reduce((sum, { run }) => sum + run.costUsd, 0);

	const byFlow = new Map<string, Placed[]>();
	const quick: Placed[] = [];
	for (const placed of inRange) {
		const { flowName, projectId } = placed.run;
		if (flowName === null) {
			quick.push(placed);
			continue;
		}
		const key = `${projectId}\n${flowName}`;
		byFlow.set(key, [...(byFlow.get(key) ?? []), placed]);
	}
	const flows = [...byFlow.values()].flatMap((ofFlow) => {
		const run = ofFlow[0]?.run;
		return run?.flowName
			? [flowSpend(run.projectId, run.flowName, ofFlow, now)]
			: [];
	});
	const saved = new Map(flows.flatMap((flow) => [...flow.saved]));
	const savings = flows
		.flatMap((flow) => flow.savings)
		.sort((a, b) => b.saves - a.saves || a.key.localeCompare(b.key));

	return {
		range,
		total: total(inRange),
		ms: inRange
			.filter(({ run }) => hasEnded(run))
			.reduce((sum, { run }) => sum + workMsOf(run, now), 0),
		runs: inRange.length,
		unknown: inRange.filter(({ run }) => run.costMissing > 0).length,
		perNight: days.map((night) => {
			const ofDay = inRange.filter(({ day }) => day === night);
			return {
				night,
				costUsd: total(ofDay),
				saves: ofDay.reduce(
					(sum, { run }) => sum + (saved.get(run.id) ?? 0),
					0,
				),
				wh: energyOf(ofDay.map(({ run }) => run)),
			};
		}),
		flows: flows
			.map((flow) => flow.row)
			.sort((a, b) => b.spent - a.spent || a.key.localeCompare(b.key)),
		quick: { runs: quick.length, spent: total(quick) },
		savings,
		saves: savings.reduce((sum, saving) => sum + saving.saves, 0),
		savesWh: sumKnown(savings.map((saving) => saving.energyWh)),
		savesMs: savings.reduce((sum, saving) => sum + saving.ms, 0),
		energy: spendEnergy(inRange.map(({ run }) => run)),
		help: helpSpend(help.filter((answer) => answer.at >= first)),
	};
}

export function summarizeSpend(
	runs: readonly RunIn[],
	options: {
		now: number;
		timeZone: string;
		days: DayStarts;
		help?: readonly AnswerCostIn[];
	},
): SpaceSpend {
	const { now, timeZone, days, help = [] } = options;
	const dayOf = days(timeZone);
	const placed = runs.map((run) => ({ run, day: dayOf(run.createdAt) }));
	const month = lastDays(wall(now, timeZone).day, now, timeZone)[0] ?? now;
	return {
		at: now,
		ranges: DAY_RANGES.map((range) =>
			spendDays(range, placed, help, now, timeZone),
		),
		helpThisMonth: help
			.filter((answer) => answer.at >= month && answer.at <= now)
			.reduce((sum, answer) => sum + (answer.costUsd ?? 0), 0),
	};
}
