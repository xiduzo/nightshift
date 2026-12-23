import {
	formatDateTime as dateTimeOf,
	formatDayTime as dayTimeOf,
	formatCost,
	formatKnownCost,
	type KnownCost,
	now,
	formatRelative as relativeOf,
	formatTime as timeOf,
	type UsageTokens,
	usageLabel,
} from "@nightshift/client";
import { nextTimeOfDay } from "@nightshift/flows";

export { formatCost, formatKnownCost, type KnownCost };

export function formatRelative(epochMs: number, at = now()): string {
	return relativeOf(epochMs, at);
}

export function formatDateTime(epochMs: number): string {
	return dateTimeOf(epochMs);
}

export function formatTime(epochMs: number): string {
	return timeOf(epochMs);
}

function noCostYet(step: {
	endedAt: number | null;
	costCalls: number;
}): boolean {
	return step.endedAt === null && step.costCalls === 0;
}

export function formatStepUsage(
	step: KnownCost & {
		endedAt: number | null;
		costCalls: number;
		metrics?: { tokens: UsageTokens } | null;
	},
): string {
	const tokens = step.metrics?.tokens;
	if (noCostYet(step)) return usageLabel(tokens, null) ?? "—";
	return usageLabel(tokens, formatKnownCost(step)) ?? "—";
}

export function costWithTokens(
	cost: string,
	tokens: UsageTokens | number | null | undefined,
): string {
	return usageLabel(tokens, cost) ?? cost;
}

export function sumKnownCost(costs: readonly KnownCost[]): KnownCost {
	return {
		costUsd: costs.reduce((sum, cost) => sum + cost.costUsd, 0),
		costEstimated: costs.some((cost) => cost.costEstimated),
		costMissing: costs.reduce((sum, cost) => sum + (cost.costMissing ?? 0), 0),
	};
}

export function costNote(cost: KnownCost): string | undefined {
	const missing = cost.costMissing ?? 0;
	const notes = [
		...(missing > 0
			? [
					missing === 1
						? "1 step did not report its cost."
						: `${missing} steps did not report their cost.`,
				]
			: []),
		...(cost.costEstimated
			? ["Night Shift estimates part of it from tokens."]
			: []),
	];
	return notes.length > 0 ? notes.join(" ") : undefined;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact" });

export function formatTokens(count: number): string {
	return compact.format(count);
}

export function truncate(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function formatDuration(ms: number): string {
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) {
		return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
	}
	const hours = Math.floor(minutes / 60);
	return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function formatSpan(ms: number): string {
	const minutes = Math.round(Math.max(0, ms) / 60_000);
	if (minutes < 1) return formatDuration(ms);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	if (hours >= 10) return `${Math.round(minutes / 60)}h`;
	const rest = minutes % 60;
	return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function formatDayTime(epochMs: number): string {
	return dayTimeOf(epochMs);
}

export function nextOccurrence(hhmm: string, at = now()): number | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (hours > 23 || minutes > 59) return null;
	const text = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
	return nextTimeOfDay(text, at);
}

export function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
