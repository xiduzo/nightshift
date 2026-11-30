import type {
	AgentAskBrief,
	AgentSessionInput,
	StepReportOutcome,
} from "../port";

export const REPORT_TOOL_NAME = "report_step";

export const DEFAULT_OUTCOMES: readonly StepReportOutcome[] = [
	"pass",
	"fail",
	"needs-input",
];

export type StepReport = {
	outcome: StepReportOutcome;
	summary: string;
	data?: unknown;
	learnings?: string[];
	helped?: string[];
	wrong?: string[];
	ask?: AgentAskBrief;
};

export const REPORT_MARKER = "NIGHTSHIFT-REPORT:";

export const MAX_LEARNINGS = 10;
export const MAX_LEARNING_LENGTH = 500;

export const LEARNINGS_RULE =
	"If you learned something about this project that would help the next agent, add it to `learnings`: a list of short notes. Leave it out otherwise.";

export const LEARNINGS_FIELD_DESCRIPTION =
	"Optional. Short notes about this project that would help the next agent. Leave it out when you have none.";

export const NOTES_RULE =
	"The notes you got have an id in brackets. If a note helped you, add its id to `helped`. If a note is wrong, add its id to `wrong`. Leave both out otherwise.";

export const HELPED_FIELD_DESCRIPTION =
	"Optional. The ids of the notes you got that helped you in this task.";
export const WRONG_FIELD_DESCRIPTION =
	"Optional. The ids of the notes you got that are wrong: what they say does not hold.";

export const MAX_BRIEF_TEXT = 2000;
export const MAX_BACKGROUND = 20;

export type ReportRules = {
	outcomes: { name: string; description?: string }[];
	output?: Record<string, unknown>;
	defaultOutcomes: boolean;
	withOutcome: boolean;
	learnings?: boolean;
	notes?: string[];
	ask?: { outcome: string; choices: string[] };
};

export const DEFAULT_RULES: ReportRules = {
	outcomes: DEFAULT_OUTCOMES.map((name) => ({ name })),
	defaultOutcomes: true,
	withOutcome: true,
};

export function reportRules(
	stepReport: AgentSessionInput["stepReport"],
): ReportRules | undefined {
	if (!stepReport) return undefined;
	if (stepReport === true) return DEFAULT_RULES;
	const own = stepReport.outcomes ?? [];
	return {
		...(own.length > 0
			? { outcomes: own, defaultOutcomes: false }
			: DEFAULT_RULES),
		withOutcome: stepReport.outcome !== false,
		...(stepReport.output ? { output: stepReport.output } : {}),
		...(stepReport.learnings ? { learnings: true } : {}),
		...(stepReport.notes?.length ? { notes: stepReport.notes } : {}),
		...(stepReport.ask ? { ask: stepReport.ask } : {}),
	};
}

export const outcomeNames = (rules: ReportRules) =>
	rules.outcomes.map((o) => o.name);

export function outcomeList(rules: ReportRules): string {
	return rules.outcomes
		.map(({ name, description }) =>
			description?.trim()
				? `${JSON.stringify(name)} (${description.trim()})`
				: JSON.stringify(name),
		)
		.join(", ");
}

export function isReportTool(
	name: string | undefined,
	reportToolId?: string,
): boolean {
	return (
		name === REPORT_TOOL_NAME ||
		(reportToolId !== undefined && name === reportToolId)
	);
}
