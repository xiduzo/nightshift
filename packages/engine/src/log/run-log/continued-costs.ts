import type { AgentUsage } from "@nightshift/agents/types";
import { isCustomHarness } from "@nightshift/flows";
import type { EnginePayloads, LoggedEvent } from "../events";

export type TokenPrice = (
	usage: AgentUsage,
	model: string,
	at: number,
) => number | undefined;

export type CostFix = {
	seq: number;
	was: number;
	costUsd: number;
	by: "growth" | "tokens";
};

export type CostFixes = { fixes: CostFix[]; unpriced: number };

type SessionEnd = Extract<LoggedEvent, { type: "SessionEnded" }>;

type Call = {
	harness: string;
	harnessSessionId: string | null;
	resumeSessionId: string | null;
	model: string | null;
	end: SessionEnd | null;
};

const HOUR_CACHE_HARNESS = "claude-code";

const STORED_RUNNING_TOTAL: ReadonlySet<string> = new Set([
	"claude-code",
	"copilot",
	"gemini",
	"cursor",
]);

export function storedRunningTotal(harness: unknown): boolean {
	return (
		typeof harness === "string" &&
		(STORED_RUNNING_TOTAL.has(harness) || isCustomHarness(harness))
	);
}

function reportedTotal(end: SessionEnd | null | undefined): number | null {
	if (end?.payload.costSource !== "reported") return null;
	return end.payload.costUsd;
}

function tokenUsage(call: Call, usage: AgentUsage): AgentUsage {
	if (
		call.harness !== HOUR_CACHE_HARNESS ||
		usage.cacheWriteTokens === undefined ||
		usage.cacheWrite1hTokens !== undefined
	) {
		return usage;
	}
	return { ...usage, cacheWrite1hTokens: usage.cacheWriteTokens };
}

function tokensCost(call: Call, price: TokenPrice): number | undefined {
	const usage = call.end?.payload.usage;
	if (!usage || !call.model || !call.end) return undefined;
	if (usage.inputTokens + usage.outputTokens === 0) return undefined;
	return price(tokenUsage(call, usage), call.model, call.end.at);
}

function callsOf(events: readonly LoggedEvent[]): Call[] {
	const calls = new Map<string, Call>();
	for (const e of events) {
		if (!e.sessionId) continue;
		if (e.type === "SessionStarted") {
			calls.set(e.sessionId, {
				harness: e.payload.harness,
				harnessSessionId: null,
				resumeSessionId: e.payload.resumeSessionId,
				model: null,
				end: null,
			});
			continue;
		}
		const call = calls.get(e.sessionId);
		if (!call) continue;
		if (e.type === "HarnessSessionAssigned") {
			call.harnessSessionId ??= e.payload.harnessSessionId;
			call.model ??= e.payload.model;
		} else if (e.type === "SessionEnded") {
			call.end ??= e;
		}
	}
	return [...calls.values()];
}

export function continuedCostFixes(
	events: readonly LoggedEvent[],
	through: number,
	price: TokenPrice,
): CostFixes {
	const fixes: CostFix[] = [];
	let unpriced = 0;
	const lastOf = new Map<string, Call>();
	for (const call of callsOf(events)) {
		const key = call.harnessSessionId ?? call.resumeSessionId;
		if (!key) continue;
		const before = lastOf.get(key);
		lastOf.set(key, call);
		const was = reportedTotal(call.end);
		if (
			!storedRunningTotal(call.harness) ||
			typeof call.resumeSessionId !== "string" ||
			call.end === null ||
			was === null ||
			call.end.seq > through
		) {
			continue;
		}
		const earlier = reportedTotal(before?.end);
		if (earlier !== null && earlier <= was) {
			fixes.push({
				seq: call.end.seq,
				was,
				costUsd: was - earlier,
				by: "growth",
			});
			continue;
		}
		const tokens = tokensCost(call, price);
		if (tokens === undefined) {
			unpriced++;
			continue;
		}
		fixes.push({
			seq: call.end.seq,
			was,
			costUsd: Math.min(tokens, was),
			by: "tokens",
		});
	}
	return { fixes, unpriced };
}

export function withCostFixes(
	events: readonly LoggedEvent[],
	fixes: readonly CostFix[],
): LoggedEvent[] {
	const bySeq = new Map(fixes.map((fix) => [fix.seq, fix]));
	return events.map((e) => {
		const fix = bySeq.get(e.seq);
		if (!fix || e.type !== "SessionEnded") return e;
		const payload: EnginePayloads["SessionEnded"] = {
			...e.payload,
			costUsd: fix.costUsd,
			costSource: "estimated",
		};
		return { ...e, payload };
	});
}
