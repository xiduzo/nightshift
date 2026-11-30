import type { ProjectFlowMap } from "@nightshift/flows";
import { iso, parseInstant } from "@nightshift/time";
import type { AuthoringRun } from "./authoring";

export const RUN_TOOLS = {
	listRuns: "list_runs",
	stopRun: "stop_run",
	needsMe: "needs_me",
	answerGate: "answer_gate",
} as const;

export const RUN_STATUSES = [
	"running",
	"waiting",
	"sleeping",
	"finished",
	"failed",
	"stopped",
	"interrupted",
] as const;

export type TerminalRunStatus = (typeof RUN_STATUSES)[number];

export type TerminalCost = {
	usd: number;
	estimated: boolean;
	missing: number;
	calls: number;
	basis: "billed" | "estimated" | "unknown" | null;
};

export type TerminalRunSummary = {
	id: string;
	flowName: string | null;
	title: string;
	status: string;
	reason: string | null;
	createdAt: number;
	endedAt: number | null;
	cost: TerminalCost;
	prUrl: string | null;
	test?: { pinned: string[]; skipped: string[] };
};

export type TerminalGate = {
	runId: string;
	stepId: string;
	projectId: string;
	projectName: string;
	flowName: string | null;
	runTitle: string;
	question: string;
	choices: {
		name: string;
		description?: string;
		needsNote?: true;
		impact?: string;
	}[];
	urgency: "now" | "today" | "later";
	brief: {
		situation: string | null;
		background: { text: string; source: string | null }[];
		recommendation: { option: string | null; reason: string | null } | null;
	};
	openedAt: number;
	deadline: { at: number; choose: string } | null;
	canAnswer: boolean;
	answerPending: boolean;
};

export type TerminalReport = {
	stepId: string;
	text: string;
	partial: boolean;
	cut: boolean;
};

export type TerminalRunPort = {
	flows(projectId: string): Promise<ProjectFlowMap>;
	runs(
		projectId: string,
		query: { limit: number; statuses?: TerminalRunStatus[] },
	): Promise<TerminalRunSummary[]>;
	run(
		projectId: string,
		runId: string,
	): Promise<{
		run: AuthoringRun;
		flowName: string | null;
		cost: TerminalCost;
		prUrl: string | null;
		report: TerminalReport | null;
	} | null>;
	stopRun(runId: string, when: "now" | "after-step"): Promise<void>;
	gates(): Promise<TerminalGate[]>;
	answerGate(answer: {
		runId: string;
		stepId: string;
		choice: string;
		note?: string;
	}): Promise<void>;
	runLink(runId: string, stepId?: string): string;
};

const REPORT_LIMIT = 8_000;

export function reportSection(report: TerminalReport, link: string): string {
	const long = report.text.length > REPORT_LIMIT;
	const text = long
		? report.text.slice(0, REPORT_LIMIT).trimEnd()
		: report.text.trimEnd();
	const notes = [
		...(long || report.partial
			? [`(Only the start of the report. Read all of it at ${link})`]
			: []),
		...(report.cut
			? ["(Night Shift kept the first 64 KB of this report.)"]
			: []),
	];
	return [
		"## The report of the run",
		"",
		"What the run produced, written by its End node:",
		"",
		text,
		...(notes.length > 0 ? ["", ...notes] : []),
	].join("\n");
}

export const projectProperty = {
	type: "string",
	description:
		"The project: its id or name from list_projects. Leave it out for the project of the folder you work in.",
};

export const sinceProperty = {
	type: "string",
	description:
		"A time: an ISO date or time (2026-10-30, 2026-10-30T07:00:00Z), or a span back from now (12h, 2d, 30m).",
};

const SPAN = /^(\d+(?:\.\d+)?)\s*(m|h|d)$/i;
const SPAN_MS = { m: 60_000, h: 60 * 60_000, d: 24 * 60 * 60_000 } as const;

export function sinceOf(value: unknown, now: number): number | undefined {
	if (value === undefined || value === null || value === "") return undefined;
	if (typeof value === "string") {
		const span = SPAN.exec(value.trim());
		if (span) {
			const unit = (span[2] as string).toLowerCase() as keyof typeof SPAN_MS;
			return now - Number(span[1]) * SPAN_MS[unit];
		}
		const at = parseInstant(value);
		if (!Number.isNaN(at)) return at;
	}
	throw new Error(
		"Give `since` as an ISO date or time (2026-10-30T07:00:00Z) or a span back from now (12h, 2d).",
	);
}

function dollars(usd: number): string {
	return `$${usd.toFixed(2)}`;
}

export function costText(cost: TerminalCost): string | null {
	if (cost.calls === 0 && cost.usd === 0) return null;
	const basis =
		cost.basis ??
		(cost.missing > 0 ? "unknown" : cost.estimated ? "estimated" : "billed");
	switch (basis) {
		case "unknown":
			return cost.usd > 0 ? `at least ${dollars(cost.usd)}` : "cost unknown";
		case "estimated":
			return `about ${dollars(cost.usd)}`;
		case "billed":
			return dollars(cost.usd);
	}
}

export const isoOrNull = (at: number | null): string | null =>
	at === null ? null : iso(at);

export function gateIdOf(gate: { runId: string; stepId: string }): string {
	return `${gate.runId}:${gate.stepId}`;
}

export function parseGateId(value: unknown): { runId: string; stepId: string } {
	const text = typeof value === "string" ? value.trim() : "";
	const at = text.indexOf(":");
	if (at <= 0 || at === text.length - 1) {
		throw new Error(
			`Give the Gate's id in \`gate\`, as ${RUN_TOOLS.needsMe} gives it.`,
		);
	}
	return { runId: text.slice(0, at), stepId: text.slice(at + 1) };
}

export function statusesOf(value: unknown): TerminalRunStatus[] | undefined {
	if (value === undefined || value === null || value === "") return undefined;
	const given = Array.isArray(value) ? value : [value];
	const known = new Set<string>(RUN_STATUSES);
	const wrong = given.filter((s) => typeof s !== "string" || !known.has(s));
	if (wrong.length > 0 || given.length === 0) {
		throw new Error(
			`Give \`status\` as one or more of: ${RUN_STATUSES.join(", ")}.`,
		);
	}
	return given as TerminalRunStatus[];
}
