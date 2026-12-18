import type { ElkNode } from "elkjs/lib/elk-api.js";

let loading: Promise<(graph: ElkNode) => Promise<ElkNode>> | undefined;

function startElk() {
	const started = Promise.all([
		import("elkjs/lib/elk-api.js"),
		import("elkjs/lib/elk-worker.min.js?url"),
	])
		.then(([{ default: ELK }, { default: workerUrl }]) => {
			const elk = new ELK({ workerUrl });
			return (graph: ElkNode) => elk.layout(graph);
		})
		.catch((error: unknown) => {
			if (loading === started) loading = undefined;
			throw error;
		});
	return started;
}

export function loadElk() {
	loading ??= startElk();
	return loading;
}
