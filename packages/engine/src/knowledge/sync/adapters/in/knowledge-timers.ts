export const TIMERS = {
	firstReconcileMs: 15_000,
	retryMs: 60_000,
	firstCollectMs: 60 * 60_000,
	collectMs: 24 * 60 * 60_000,
	firstMeasureMs: 60 * 60_000,
	measureMs: 24 * 60 * 60_000,
};

export type KnowledgeTimes = typeof TIMERS;

export function startKnowledgeTimers(
	cases: {
		reconcileAll(): Promise<void>;
		retryPending(): Promise<void>;
		collect(): Promise<unknown> | undefined;
		measure(): Promise<void>;
	},
	given: Partial<KnowledgeTimes> = {},
): () => void {
	const times = { ...TIMERS, ...given };
	const first = setTimeout(() => {
		cases.reconcileAll().catch((error) => {
			console.warn("The knowledge was not brought in step:", error);
		});
	}, times.firstReconcileMs);
	const retry = setInterval(() => {
		cases.retryPending().catch(() => {});
	}, times.retryMs);
	const collectNow = () => {
		cases.collect()?.catch((error) => {
			console.warn("The old knowledge content was not removed:", error);
		});
	};
	const firstCollect = setTimeout(collectNow, times.firstCollectMs);
	const collect = setInterval(collectNow, times.collectMs);
	const measureNow = () => {
		cases.measure().catch((error) => {
			console.warn("The knowledge documents were not measured:", error);
		});
	};
	const firstMeasure = setTimeout(measureNow, times.firstMeasureMs);
	const measure = setInterval(measureNow, times.measureMs);
	for (const timer of [
		first,
		retry,
		firstCollect,
		collect,
		firstMeasure,
		measure,
	]) {
		timer.unref();
	}
	return () => {
		clearTimeout(first);
		clearInterval(retry);
		clearTimeout(firstCollect);
		clearInterval(collect);
		clearTimeout(firstMeasure);
		clearInterval(measure);
	};
}
