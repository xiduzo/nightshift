import type { AgentSessionInput } from "../port";
import {
	LEARNINGS_RULE,
	NOTES_RULE,
	outcomeList,
	REPORT_MARKER,
	REPORT_TOOL_NAME,
	type ReportRules,
	reportRules,
} from "./step-report";

const OUTCOME_RULE =
	'Use outcome "pass" when the task is done, "fail" when it is not, and "needs-input" when you need a person to decide or provide something.';

const SUMMARY_RULE =
	"Put a one or two sentence summary of the result in `summary`: later steps and the person read it, often without the rest of your work.";

function outcomeRule(rules: ReportRules): string[] {
	if (!rules.withOutcome) return [];
	return [
		rules.defaultOutcomes
			? OUTCOME_RULE
			: `Pick the outcome that fits: ${outcomeList(rules)}.`,
	];
}

export function toolReportInstruction(rules: ReportRules): string {
	return [
		`When you are done, call the \`${REPORT_TOOL_NAME}\` tool exactly once, as your last action. Night Shift reads this report to pick the next step.`,
		...outcomeRule(rules),
		SUMMARY_RULE,
		...(rules.output
			? [
					"Put the structured result in `data`; it must match the tool's schema for `data`.",
					`When the tool answers that \`data\` does not match, fix \`data\` and call \`${REPORT_TOOL_NAME}\` again.`,
				]
			: []),
		...(rules.learnings ? [LEARNINGS_RULE] : []),
		...(rules.notes ? [NOTES_RULE] : []),
		...(rules.ask ? [askRule(rules.ask.outcome)] : []),
	].join(" ");
}

function askRule(outcome: string): string {
	return `When you report "${outcome}", also fill \`ask\`: how urgent the question is, why a person must decide, what you already did or checked, the choice you recommend, and what each choice does. Leave out what you do not know.`;
}

export function textReportInstruction(rules: ReportRules): string {
	const outcome = rules.withOutcome
		? `"outcome": ${JSON.stringify(rules.outcomes[0]?.name ?? "pass")}, `
		: "";
	const data = rules.output ? ', "data": <the structured result>' : "";
	return [
		"Night Shift reads a report from you to pick the next step. When you are done, end your final message with exactly one line in this format:",
		`${REPORT_MARKER} {${outcome}"summary": "One or two sentences about the result."${data}}`,
		...outcomeRule(rules),
		...(rules.output
			? [
					`Put the structured result in "data", on that same line. It must match this JSON Schema: ${JSON.stringify(rules.output)}`,
				]
			: []),
		...(rules.learnings
			? [`${LEARNINGS_RULE} Put it on that same line: "learnings": ["…"].`]
			: []),
		...(rules.notes
			? [
					`${NOTES_RULE} Put them on that same line: "helped": ["…"], "wrong": ["…"].`,
				]
			: []),
	].join("\n");
}

export type StepReportSetup = {
	prompt: string;
	allowedTools: string[] | undefined;
	withTool: boolean;
};

export function stepReportSetup(
	input: Pick<AgentSessionInput, "prompt" | "stepReport" | "permissionMode">,
	allowedTools: string[] | undefined,
	reportToolId?: string,
): StepReportSetup {
	const rules = reportRules(input.stepReport);
	if (!rules) {
		return { prompt: input.prompt, allowedTools, withTool: false };
	}
	if (input.permissionMode === "plan") {
		return {
			prompt: `${input.prompt}\n\n${textReportInstruction(rules)}`,
			allowedTools,
			withTool: false,
		};
	}
	return {
		prompt: `${input.prompt}\n\n${toolReportInstruction(rules)}`,
		allowedTools: reportToolId
			? [...new Set([...(allowedTools ?? []), reportToolId])]
			: allowedTools,
		withTool: true,
	};
}
