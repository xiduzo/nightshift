import type { NightRange, Spread } from "./measure-types";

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

export type SpendStep = {
	key: string;
	nodeId: string;
	via?: string;
	perRun: number;
	most: number;
	timesPerRun: number;
};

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
	step?: { nodeId: string; via?: string };
};

export type SpendFlow = {
	key: string;
	projectId: string;
	flow: string;
	runs: number;
	spent: number;
	usual: Spread | null;
	steadiness: CostSteadiness | null;
	saves: number;
	steps: SpendStep[];
};

export type SpendDay = {
	night: number;
	costUsd: number;
	saves: number;
};

export type HelpSpend = {
	total: number;
	answers: number;
	unknown: number;
	agents: { agent: HelpAgent; answers: number; costUsd: number }[];
};

export type SpendDays = {
	nights: NightRange;
	total: number;
	before: number;
	runs: number;
	unknown: number;
	perNight: SpendDay[];
	flows: SpendFlow[];
	quick: { runs: number; spent: number };
	savings: SpendSaving[];
	saves: number;
	help: HelpSpend;
};

export type SpaceSpend = {
	at: number;
	ranges: SpendDays[];
	helpThisMonth: number;
};
