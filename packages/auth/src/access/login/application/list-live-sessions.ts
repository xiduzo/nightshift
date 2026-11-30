import type { SessionStore } from "./ports";

export type ListLiveSessionsPorts = {
	sessionStore: Pick<SessionStore, "live">;
};

export type ListLiveSessions = { sessionIds: readonly string[]; at: number };

export const listLiveSessions =
	(ports: ListLiveSessionsPorts) =>
	async (request: ListLiveSessions): Promise<Set<string>> => {
		if (request.sessionIds.length === 0) return new Set();
		return ports.sessionStore.live(request.sessionIds, request.at);
	};
