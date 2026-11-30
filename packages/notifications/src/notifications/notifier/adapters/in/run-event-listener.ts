import type { LandedFact, ScheduleMissed } from "@nightshift/engine";

export type RunEventFeed = {
	subscribe(listener: (facts: readonly LandedFact[]) => void): () => void;
	onScheduleMissed?(listener: (missed: ScheduleMissed) => void): () => void;
};

export type RunEventHandlers = {
	stopped(): boolean;
	landed(facts: readonly LandedFact[]): void;
	missed(missed: ScheduleMissed): void;
};

export function listenToRunEvents(
	feed: RunEventFeed,
	handlers: RunEventHandlers,
): () => void {
	const offFacts = feed.subscribe((facts) => {
		if (handlers.stopped()) return;
		handlers.landed(facts);
	});
	const offMissed = feed.onScheduleMissed?.((missed) => {
		if (handlers.stopped()) return;
		handlers.missed(missed);
	});
	return () => {
		offFacts();
		offMissed?.();
	};
}
