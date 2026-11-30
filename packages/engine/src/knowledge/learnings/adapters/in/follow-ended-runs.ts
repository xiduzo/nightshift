export type EndedRunsFeed = {
	onLandedFacts(
		listener: (
			facts: readonly { kind: string; spaceId: string; runId: string }[],
		) => void,
	): () => void;
	runHere(runId: string): Promise<{ walkedHere: boolean } | null>;
};

export function followEndedRuns(
	runs: EndedRunsFeed,
	lookBack: (request: { spaceId: string; runId: string }) => Promise<unknown>,
): () => void {
	return runs.onLandedFacts((facts) => {
		for (const fact of facts) {
			if (fact.kind !== "run-ended") continue;
			void (async () => {
				const here = await runs.runHere(fact.runId);
				if (!here?.walkedHere) return;
				await lookBack({ spaceId: fact.spaceId, runId: fact.runId });
			})().catch((error: unknown) => {
				console.warn("Night Shift did not look back at a run:", error);
			});
		}
	});
}
