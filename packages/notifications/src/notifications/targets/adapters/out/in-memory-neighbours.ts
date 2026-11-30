import type { Sessions } from "../../application/ports";

/** @filledBy auth`) */

export function inMemorySessions() {
	const ends = new Map<string, { personId: string; endsAt: number }>();
	const sessions = {
		ended: [] as string[],
		add(sessionId: string, personId: string, endsAt: number) {
			ends.set(sessionId, { personId, endsAt });
		},
		async live(sessionIds: readonly string[], at: number) {
			return new Set(
				sessionIds.filter((id) => (ends.get(id)?.endsAt ?? 0) > at),
			);
		},
		async end(personId: string, sessionId: string) {
			sessions.ended.push(`${personId}:${sessionId}`);
			if (ends.get(sessionId)?.personId === personId) ends.delete(sessionId);
		},
	};
	return sessions satisfies Sessions;
}
