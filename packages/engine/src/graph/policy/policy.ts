import type { Policy, ResolvedPolicy } from "@nightshift/flows";
import type { WalkSettings } from "../../contract";
import type { PolicyWaitReason, RunEndReason } from "../../log";

export function resolvePolicy(
	own: Policy | undefined,
	defaults: WalkSettings["policy"],
): ResolvedPolicy {
	return {
		usageLimitFirstWaitMinutes:
			own?.usageLimitFirstWaitMinutes ?? defaults.usageLimitFirstWaitMinutes,
		usageLimitMaxWaitMinutes:
			own?.usageLimitMaxWaitMinutes ?? defaults.usageLimitMaxWaitMinutes,
		networkGraceMinutes:
			own?.networkGraceMinutes ?? defaults.networkGraceMinutes,
		idleMinutes: own?.idleMinutes ?? defaults.idleMinutes,
		...(own?.maxSteps !== undefined ? { maxSteps: own.maxSteps } : {}),
		...(own?.budgetUsd !== undefined ? { budgetUsd: own.budgetUsd } : {}),
		...(own?.maxTurns !== undefined ? { maxTurns: own.maxTurns } : {}),
	};
}

export const NETWORK_WAITS_MINUTES = [1, 2, 5, 10, 15] as const;

export type WaitPlan =
	| { kind: "wait"; until: number; since: number; message: string }
	| { kind: "give-up"; error: string; endReason: RunEndReason };

export type WaitStreak = { count: number; since: number };

export function planWait(input: {
	reason: PolicyWaitReason;
	streak: WaitStreak | null;
	message: string;
	resetAt: number | null;
	policy: ResolvedPolicy;
	now: number;
	minuteMs: number;
}): WaitPlan {
	const { reason, policy, now, minuteMs } = input;
	const earlier = input.streak?.count ?? 0;
	const since = input.streak?.since ?? now;
	if (reason === "usage-limit") {
		if (input.resetAt !== null) {
			const until = Math.max(input.resetAt + minuteMs, now);
			return {
				kind: "wait",
				until,
				since,
				message: `Usage limit: ${input.message}. The step continues a minute after the reset.`,
			};
		}
		const minutes = Math.min(
			policy.usageLimitFirstWaitMinutes * 2 ** earlier,
			policy.usageLimitMaxWaitMinutes,
		);
		return {
			kind: "wait",
			until: now + minutes * minuteMs,
			since,
			message: `Usage limit: ${input.message}. The step continues in ${minutes} min.`,
		};
	}
	const minutes =
		NETWORK_WAITS_MINUTES[
			Math.min(earlier, NETWORK_WAITS_MINUTES.length - 1)
		] ?? 15;
	const pause = minutes * minuteMs;
	if (now - since + pause > policy.networkGraceMinutes * minuteMs) {
		return {
			kind: "give-up",
			error: `The network was down for more than ${policy.networkGraceMinutes} min: ${input.message}`,
			endReason: "agent.network",
		};
	}
	return {
		kind: "wait",
		until: now + pause,
		since,
		message: `Network: ${input.message}. The step continues in ${minutes} min.`,
	};
}
