export type EndedRunsFeed = {
	onLandedFacts(
		listener: (
			facts: readonly { kind: string; spaceId: string; runId: string }[],
		) => void,
	): () => void;
	runHere(runId: string): Promise<{ walkedHere: boolean } | null>;
};

type AtRunEnd = (request: {
	spaceId: string;
	runId: string;
}) => Promise<unknown>;

export function followEndedRuns(
	runs: EndedRunsFeed,
	lookBack: AtRunEnd,
	after: readonly AtRunEnd[] = [],
): () => void {
	return runs.onLandedFacts((facts) => {
		for (const fact of facts) {
			if (fact.kind !== "run-ended") continue;
			void (async () => {
				const here = await runs.runHere(fact.runId);
				if (!here?.walkedHere) return;
				const request = { spaceId: fact.spaceId, runId: fact.runId };
				await lookBack(request).catch((error: unknown) => {
					console.warn("Night Shift did not look back at a run:", error);
				});
				for (const rule of after) {
					await rule(request).catch((error: unknown) => {
						console.warn(
							"Night Shift did not judge the notes after a run:",
							error,
						);
					});
				}
			})().catch((error: unknown) => {
				console.warn("Night Shift did not look back at a run:", error);
			});
		}
	});
}
