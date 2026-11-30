import type { NewTarget, PushTarget } from "../domain/push-targets";

export type TargetStore = {
	of(personId: string): Promise<PushTarget[]>;
	byIds(ids: readonly string[]): Promise<PushTarget[]>;
	dropPhoneOfOthers(personId: string, endpoint: string): Promise<void>;
	upsert(target: NewTarget): Promise<PushTarget | null>;
	remove(personId: string, id: string): Promise<PushTarget | null>;
	forget(ids: readonly string[]): Promise<void>;
};

/** @filledBy auth */
export type Sessions = {
	live(sessionIds: readonly string[], at: number): Promise<Set<string>>;
	end(personId: string, sessionId: string): Promise<void>;
};
