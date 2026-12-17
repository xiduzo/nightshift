import type { CleanerCount } from "./energy-compare";
import type { DayRange, Spread } from "./measure-types";

export const HELP_AGENTS = [
	"builder",
	"improver",
	"explainer",
	"field-writer",
	"learner",
] as const;
export type HelpAgent = (typeof HELP_AGENTS)[number];

export type AnswerCostIn = {
	at: number;
	agent: HelpAgent;
	costUsd: number | null;
};

export const COST_STEADINESS = ["steady", "varies", "unsteady"] as const;
export type CostSteadiness = (typeof COST_STEADINESS)[number];

export const PREDICT_MEASURES = ["time", "tokens", "energy"] as const;
export type PredictMeasure = (typeof PREDICT_MEASURES)[number];

export type FlowScore = { steadiness: CostSteadiness; by: PredictMeasure };

export const SAVING_KINDS = ["unfinished", "nothing", "costly"] as const;
export type SavingKind = (typeof SAVING_KINDS)[number];

export type SpendSaving = {
	key: string;
	kind: SavingKind;
	projectId: string;
	flow: string;
	saves: number;
	runs: number;
	of: number;
	runId: string;
	energyWh: number | null;
	ms: number;
	step?: { nodeId: string; via?: string };
};

export type SpendWait = {
	key: string;
	projectId: string;
	flow: string;
	outside: number;
	of: number;
};

export type SpendEnergy = {
	wh: number | null;
	measuredWh: number;
	cleaner: CleanerCount | null;
	waits: SpendWait[];
};

export type SpendFlow = {
	key: string;
	projectId: string;
	flow: string;
	runs: number;
	spent: number;
	usual: Spread | null;
	time: Spread | null;
	tokens: Spread | null;
	energy: Spread | null;
	nothing: { runs: number; time: Spread | null };
	steady: Record<PredictMeasure, CostSteadiness | null>;
	score: FlowScore | null;
	saves: number;
	savesWh: number | null;
	energyWh: number | null;
	measuredWh: number;
	cleaner: CleanerCount | null;
};

export type SpendDay = {
	night: number;
	costUsd: number;
	saves: number;
	wh: number | null;
};

export type HelpSpend = {
	total: number;
	answers: number;
	unknown: number;
	agents: { agent: HelpAgent; answers: number; costUsd: number }[];
};

export type SpendDays = {
	range: DayRange;
	total: number;
	ms: number;
	runs: number;
	unknown: number;
	perNight: SpendDay[];
	flows: SpendFlow[];
	quick: { runs: number; spent: number };
	savings: SpendSaving[];
	saves: number;
	savesWh: number | null;
	savesMs: number;
	energy: SpendEnergy;
	help: HelpSpend;
};

export type SpaceSpend = {
	at: number;
	ranges: SpendDays[];
	helpThisMonth: number;
};
