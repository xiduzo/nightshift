import { isTestRun, isUsualRun } from "../../../run-status";
import { type DayStarts, lastDays, wall } from "./clock";
import { costlyLimit, shareOf, USUAL_PERIODS } from "./energy-compare";
import { DAY_RANGES, type DayRange, type Spread } from "./measure-types";
import type { RunIn } from "./runs";
import { cleanerOf, energyOf, energySaved, spendEnergy } from "./spend-energy";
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
	type SpendStep,
} from "./spend-types";
import { hasEnded, spreadOf } from "./stats";

const STEADINESS_MIN_RUNS = 3;
const STEADY_SHARE = 0.2;
const STEADY_MAX = 2;
const UNSTEADY_Q3 = 2;
const UNSTEADY_MAX = 4;
const NOTHING_MIN_RUNS = 2;
const STEP_ROWS = 8;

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

type StepTally = SpendStep & { total: number; landed: number };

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

function stepRows(runs: readonly RunIn[]): SpendStep[] {
	return [...stepTallies(runs).values()]
		.filter((step) => step.most > 0)
		.sort((a, b) => b.perRun - a.perRun || a.key.localeCompare(b.key))
		.slice(0, STEP_ROWS)
		.map(({ total: _total, landed: _landed, ...step }) => step);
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
	totalWh: number | null,
): { row: SpendFlow; savings: SpendSaving[]; saved: Map<string, number> } {
	const all = placed.map(({ run }) => run);
	const own = all.filter((run) => !isTestRun(run));
	const finished = own.filter((run) => run.status === "finished");
	const known = finished.filter(
		(run) => run.costCalls > 0 && run.costMissing === 0 && isUsualRun(run),
	);
	const usual = spreadOf(known.map((run) => run.costUsd));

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
		limit === null
			? []
			: known.filter((run) => !nothing.includes(run) && run.costUsd > limit);

	const saved = new Map<string, number>();
	const savings: SpendSaving[] = [];
	const add = (
		kind: SavingKind,
		runs: readonly RunIn[],
		saves: (run: RunIn) => number,
		step?: SpendSaving["step"],
	) => {
		const newest = runs.reduce<RunIn | undefined>(
			(last, run) =>
				last === undefined || run.createdAt > last.createdAt ? run : last,
			undefined,
		);
		if (!newest) return;
		for (const run of runs) saved.set(run.id, saves(run));
		const savedWh = energySaved(kind, runs, finished);
		savings.push({
			key: `${projectId}/${flow}/${kind}`,
			kind,
			projectId,
			flow,
			saves: runs.reduce((sum, run) => sum + saves(run), 0),
			runs: runs.length,
			of: own.length,
			runId: newest.id,
			energyWh: savedWh,
			energyShare: shareOf(savedWh, totalWh),
			...(step ? { step } : {}),
		});
	};
	add("unfinished", unfinished, (run) => run.costUsd);
	add("nothing", nothing, (run) => run.costUsd);
	add(
		"costly",
		costly,
		(run) => run.costUsd - one,
		costlyStep(
			costly,
			known.filter((run) => !costly.includes(run)),
		),
	);

	const flowWh = energyOf(all);
	return {
		row: {
			key: `${projectId}/${flow}`,
			projectId,
			flow,
			runs: all.length,
			spent: all.reduce((sum, run) => sum + run.costUsd, 0),
			usual,
			steadiness: steadinessOf(usual),
			saves: savings.reduce((sum, saving) => sum + saving.saves, 0),
			energyWh: flowWh,
			energyShare: shareOf(flowWh, totalWh),
			cleaner: cleanerOf(all),
			steps: stepRows(known),
		},
		savings,
		saved,
	};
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
	const periods = lastDays(range * (USUAL_PERIODS + 1), now, timeZone);
	const both = periods.slice(range * (USUAL_PERIODS - 1));
	const days = both.slice(range);
	const first = days[0] ?? 0;
	const earliest = both[0] ?? 0;
	const earlier = Array.from({ length: USUAL_PERIODS }, (_, index) => ({
		from: periods[index * range] ?? 0,
		to: periods[(index + 1) * range] ?? 0,
	}));
	const inRange = runs.filter(({ day }) => day >= first);
	const energy = spendEnergy(inRange, runs, earlier);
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
			? [flowSpend(run.projectId, run.flowName, ofFlow, energy.wh)]
			: [];
	});
	const saved = new Map(flows.flatMap((flow) => [...flow.saved]));
	const savings = flows
		.flatMap((flow) => flow.savings)
		.sort((a, b) => b.saves - a.saves || a.key.localeCompare(b.key));

	return {
		range,
		total: total(inRange),
		before: total(runs.filter(({ day }) => day >= earliest && day < first)),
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
			};
		}),
		flows: flows
			.map((flow) => flow.row)
			.sort((a, b) => b.spent - a.spent || a.key.localeCompare(b.key)),
		quick: { runs: quick.length, spent: total(quick) },
		savings,
		saves: savings.reduce((sum, saving) => sum + saving.saves, 0),
		energy,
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
