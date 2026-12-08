import type { CostSource } from "@nightshift/agents/pricing";
import type { AgentUsage } from "@nightshift/agents/types";
import { settle } from "./fold-step";
import type { DerivedSession, RunState } from "./run-state";

export type SessionSpend = {
	usage: AgentUsage;
	costUsd: number | null;
	costSource?: CostSource | null;
};

export type LiveSpend = {
	spaceId: string;
	runId: string;
	stepId: string;
	sessionId: string;
	walkerId: string;
	spent: SessionSpend;
	at: number;
};

export function withLiveSpend(
	state: RunState,
	spends: Iterable<LiveSpend>,
): RunState {
	const sessions = new Map(state.sessions);
	const steps = new Map(state.steps);
	let lastAt = state.lastAt;
	for (const { sessionId, spent, at } of spends) {
		const known = sessions.get(sessionId);
		if (!known || known.ending !== null) continue;
		const session: DerivedSession = {
			...known,
			spent,
			lastAt: Math.max(known.lastAt, at),
		};
		sessions.set(sessionId, session);
		lastAt = Math.max(lastAt ?? at, at);
		const step = session.stepId ? steps.get(session.stepId) : undefined;
		if (!step) continue;
		steps.set(
			step.id,
			settle({
				...step,
				sessions: step.sessions.map((s) => (s.id === sessionId ? session : s)),
			}),
		);
	}
	return { ...state, sessions, steps, lastAt };
}
