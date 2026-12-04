import { useSyncExternalStore } from "react";
import type { EditingSession, SessionState } from "./editing-session";

export function useEditingSession(session: EditingSession): SessionState {
	return useSyncExternalStore(session.subscribe, session.get, session.get);
}

export function useSettledSession(session: EditingSession): SessionState {
	return useSyncExternalStore(
		session.subscribe,
		session.settled,
		session.settled,
	);
}
