import type { ElkNode } from "elkjs/lib/elk-api.js";
import type { ElkLayout } from "./elk-graph";

export type Elk = { layout: ElkLayout; stop: () => void };

let loading: Promise<Elk> | undefined;

function startElk(): Promise<Elk> {
	const started: Promise<Elk> = Promise.all([
		import("elkjs/lib/elk-api.js"),
		import("elkjs/lib/elk-worker.min.js?url"),
	])
		.then(([{ default: ELK }, { default: workerUrl }]) => {
			const elk = new ELK({ workerUrl });
			return {
				layout: (graph: ElkNode) => elk.layout(graph),
				stop: () => {
					if (loading === started) loading = undefined;
					elk.terminateWorker();
				},
			};
		})
		.catch((error: unknown) => {
			if (loading === started) loading = undefined;
			throw error;
		});
	return started;
}

export function loadElk(): Promise<Elk> {
	loading ??= startElk();
	return loading;
}
