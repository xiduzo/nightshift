import { learningNotes } from "@nightshift/flows";
import type { AgentAskBrief } from "../port";
import {
	DEFAULT_RULES,
	MAX_BACKGROUND,
	MAX_BRIEF_TEXT,
	MAX_LEARNING_LENGTH,
	MAX_LEARNINGS,
	outcomeNames,
	REPORT_MARKER,
	type ReportRules,
	type StepReport,
} from "./step-report";

export const INVALID_REPORT_TEXT = "Invalid report. Expected";

export const INVALID_DATA_TEXT =
	"The report was not recorded: `data` does not match its schema.";

const REFUSED_REPORT = new RegExp(
	[
		INVALID_REPORT_TEXT.replaceAll(".", "\\."),
		"InputValidationError",
		"MCP error -32602",
		"\\bpermission",
		"\\bdenied\\b",
		"\\bnot allowed\\b",
		"\\b(?:user|you) (?:rejected|declined|denied|refused|cancell?ed)\\b",
		"\\brejected by the user\\b",
		"(?:doesn't|does not) want to proceed",
		"prevents you from using",
	].join("|"),
	"i",
);

export function isRefusedReport(text: string): boolean {
	if (text.includes(INVALID_DATA_TEXT)) return false;
	return REFUSED_REPORT.test(text);
}

export function parseStepReport(
	input: unknown,
	rules: ReportRules = DEFAULT_RULES,
): StepReport | undefined {
	if (typeof input !== "object" || input === null) return undefined;
	const { outcome, summary, data, learnings, ask, helped, wrong } =
		input as Record<string, unknown>;
	if (rules.withOutcome) {
		if (typeof outcome !== "string") return undefined;
		if (!outcomeNames(rules).includes(outcome)) return undefined;
	}
	if (typeof summary !== "string") return undefined;
	if (rules.output && data === undefined) return undefined;
	const notes = rules.learnings ? learningsOf(learnings) : [];
	const isWrong = noteIdsOf(wrong, rules.notes);
	const didHelp = noteIdsOf(helped, rules.notes).filter(
		(id) => !isWrong.includes(id),
	);
	const brief =
		rules.ask && outcome === rules.ask.outcome ? askBriefOf(ask) : undefined;
	return {
		outcome: rules.withOutcome ? (outcome as string) : "",
		summary: summary.trim(),
		...(rules.output ? { data: unwrapJsonText(data, rules.output) } : {}),
		...(notes.length > 0 ? { learnings: notes } : {}),
		...(didHelp.length > 0 ? { helped: didHelp } : {}),
		...(isWrong.length > 0 ? { wrong: isWrong } : {}),
		...(brief ? { ask: brief } : {}),
	};
}

function askBriefOf(value: unknown): AgentAskBrief | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const raw = value as Record<string, unknown>;
	const text = (part: unknown): string | undefined => {
		if (typeof part !== "string" || part.trim() === "") return undefined;
		const trimmed = part.trim();
		return trimmed.length > MAX_BRIEF_TEXT
			? `${trimmed.slice(0, MAX_BRIEF_TEXT - 1)}…`
			: trimmed;
	};
	const brief: AgentAskBrief = {};
	const urgency = text(raw.urgency);
	if (urgency) brief.urgency = urgency;
	const situation = text(raw.situation);
	if (situation) brief.situation = situation;
	if (Array.isArray(raw.background)) {
		const items = raw.background
			.map(text)
			.filter((item): item is string => item !== undefined)
			.slice(0, MAX_BACKGROUND);
		if (items.length > 0) brief.background = items;
	}
	const recommend = raw.recommend as Record<string, unknown> | undefined;
	const choice = text(recommend?.choice);
	if (choice) {
		const reason = text(recommend?.reason);
		brief.recommend = { choice, ...(reason ? { reason } : {}) };
	}
	if (typeof raw.impacts === "object" && raw.impacts !== null) {
		const impacts = Object.fromEntries(
			Object.entries(raw.impacts).flatMap(([name, impact]) => {
				const said = text(impact);
				return said ? [[name, said]] : [];
			}),
		);
		if (Object.keys(impacts).length > 0) brief.impacts = impacts;
	}
	return Object.keys(brief).length > 0 ? brief : undefined;
}

function noteIdsOf(value: unknown, known: readonly string[] = []): string[] {
	if (!Array.isArray(value)) return [];
	const said = value.flatMap((id) =>
		typeof id === "string" ? [id.trim().replace(/^\[|\]$/g, "")] : [],
	);
	return known.filter((id) => said.includes(id));
}

function learningsOf(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return learningNotes(
		value.filter((note): note is string => typeof note === "string"),
	)
		.slice(0, MAX_LEARNINGS)
		.map((note) =>
			note.length > MAX_LEARNING_LENGTH
				? `${note.slice(0, MAX_LEARNING_LENGTH - 1)}…`
				: note,
		);
}

function unwrapJsonText(
	data: unknown,
	schema: Record<string, unknown>,
): unknown {
	if (typeof data !== "string") return data;
	const type = schema.type;
	if (type === "string" || (Array.isArray(type) && type.includes("string"))) {
		return data;
	}
	try {
		const parsed: unknown = JSON.parse(data);
		return typeof parsed === "object" && parsed !== null ? parsed : data;
	} catch {
		return data;
	}
}

export function parseTextReport(
	text: string,
	rules: ReportRules = DEFAULT_RULES,
): StepReport | undefined {
	const lines = text.split(/\r?\n/).reverse();
	for (const line of lines) {
		const trimmed = line.trim().replace(/^`+|`+$/g, "");
		if (!trimmed.startsWith(REPORT_MARKER)) continue;
		try {
			return parseStepReport(
				JSON.parse(trimmed.slice(REPORT_MARKER.length).trim()),
				rules,
			);
		} catch {
			return undefined;
		}
	}
	return undefined;
}
