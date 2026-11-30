import type { AgentEvent } from "@nightshift/agents/types";
import { stableJson } from "@nightshift/flows";

export const LOOP_REPEATS = 3;

export type GuardTrip =
	| { kind: "turns"; limit: number }
	| { kind: "looping"; tool: string };

export type SessionGuards = {
	see(event: AgentEvent): GuardTrip | null;
};

export function sessionGuards(options: {
	maxTurns: number | null;
}): SessionGuards {
	const { maxTurns } = options;
	let turns = 0;
	let replyOver = true;
	let lastCall: string | null = null;
	let repeats = 0;
	let tripped = false;

	const trip = (found: GuardTrip): GuardTrip => {
		tripped = true;
		return found;
	};

	return {
		see(event) {
			if (tripped) return null;
			if ("parentToolCallId" in event && event.parentToolCallId) return null;
			switch (event.type) {
				case "text":
				case "tool-start":
					if (replyOver) {
						replyOver = false;
						turns += 1;
						if (maxTurns !== null && turns > maxTurns) {
							return trip({ kind: "turns", limit: maxTurns });
						}
					}
					return null;
				case "tool-result":
				case "report":
					replyOver = true;
					return null;
				case "tool-end": {
					const call = `${event.name}\u0000${stableJson(event.input)}`;
					repeats = call === lastCall ? repeats + 1 : 1;
					lastCall = call;
					return repeats >= LOOP_REPEATS
						? trip({ kind: "looping", tool: event.name })
						: null;
				}
				default:
					return null;
			}
		},
	};
}
