import type { BuiltInOutcome } from "@nightshift/flows";

import { formatDay, now } from "../../time";
import type { RunResult, RunSummary, StepOutcome } from "../types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function agoLabel(at: number, atNow = now()): string {
	const ago = atNow - at;
	if (ago < MINUTE) return "just now";
	if (ago < HOUR) return `${Math.floor(ago / MINUTE)} min ago`;
	if (ago < DAY) return `${Math.floor(ago / HOUR)} h ago`;
	const days = Math.floor(ago / DAY);
	if (days === 1) return "yesterday";
	if (days < 7) return `${days} days ago`;
	return formatDay(at);
}

export function formatCountdown(ms: number): string {
	const total = Math.max(0, Math.ceil(ms / 1000));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
		: `${minutes}:${seconds}`;
}

export type KnownCost = {
	costUsd: number;
	costEstimated?: boolean;
	costMissing?: number;
};

function dollars(maximumFractionDigits: number): Intl.NumberFormat {
	return new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: "USD",
		minimumFractionDigits: 2,
		maximumFractionDigits,
	});
}

const cents = dollars(2);
const smallAmount = dollars(4);

export function formatCost(usd: number | null | undefined): string {
	if (usd == null) return "—";
	return (usd > 0 && usd < 1 ? smallAmount : cents).format(usd);
}

export function formatKnownCost(cost: KnownCost): string {
	const missing = cost.costMissing ?? 0;
	if (missing === 0) return formatCost(cost.costUsd);
	return cost.costUsd > 0 ? `${formatCost(cost.costUsd)}+` : "—";
}

export function costLabel(
	run: Pick<RunSummary, "costUsd" | "costMissing" | "costCalls">,
): string | null {
	if (run.costCalls === 0 && run.costUsd === 0) return null;
	if (run.costUsd === 0 && run.costMissing > 0) return null;
	return formatKnownCost(run);
}

export function flowLabel(run: Pick<RunSummary, "flowName">): string {
	return run.flowName ?? "Quick run";
}

const OUTCOME_LABELS: Record<BuiltInOutcome, string> = {
	pass: "Pass",
	fail: "Fail",
	"needs-input": "Needs input",
	done: "Done",
	halted: "Halted",
	timeout: "Timed out",
	error: "Error",
	stopped: "Stopped",
	interrupted: "Interrupted",
};

export function stepOutcomeLabel(outcome: StepOutcome): string {
	return Object.hasOwn(OUTCOME_LABELS, outcome)
		? OUTCOME_LABELS[outcome as BuiltInOutcome]
		: outcome;
}

const RESULT_LABELS: Record<RunResult, string> = {
	done: "Done",
	"nothing-to-do": "Nothing to do",
	failed: "Failed",
};

export function runEndLine(
	run: Pick<RunSummary, "result" | "reason">,
): string | null {
	if (!run.result) return null;
	const label = RESULT_LABELS[run.result];
	return run.reason ? `${label}: ${run.reason}` : label;
}

export function compactCount(count: number): string {
	const round = (value: number) =>
		value < 100
			? String(Math.round(value * 10) / 10)
			: String(Math.round(value));
	if (count < 1000) return String(Math.round(count));
	if (count < 999_500) return `${round(count / 1000)}K`;
	return `${round(count / 1_000_000)}M`;
}

export type UsageTokens = { input: number; output: number };

function asTokens(
	tokens: UsageTokens | number | null | undefined,
): UsageTokens | null {
	if (typeof tokens === "number") {
		return tokens > 0 ? { input: tokens, output: 0 } : null;
	}
	return tokens ?? null;
}

export function tokensLabel(
	tokens: UsageTokens | number | null | undefined,
): string | null {
	const counts = asTokens(tokens);
	const used = counts ? counts.input + counts.output : 0;
	return used > 0 ? `${compactCount(used)} tokens` : null;
}

export function usageLabel(
	tokens: UsageTokens | number | null | undefined,
	cost: string | null | undefined,
): string | null {
	const money = cost && cost !== "—" ? cost : null;
	const parts = [tokensLabel(tokens), money].filter(
		(part): part is string => part !== null,
	);
	return parts.length > 0 ? parts.join(" · ") : null;
}

export function tokensSplit(
	tokens: UsageTokens | null | undefined,
): string | null {
	if (!tokens || tokens.input + tokens.output === 0) return null;
	return `${compactCount(tokens.input)} in, ${compactCount(tokens.output)} out`;
}

export function formatWh(wh: number): string {
	if (wh >= 1000) return `${(wh / 1000).toFixed(1)} kWh`;
	if (wh >= 10) return `${Math.round(wh)} Wh`;
	return `${wh.toFixed(1)} Wh`;
}
