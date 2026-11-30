import type { ElkNode } from "elkjs/lib/elk-api.js";
import type { ElkLayout } from "./elk-graph";

let loading: Promise<ElkLayout> | undefined;

export function loadElk(): Promise<ElkLayout> {
	loading ??= Promise.all([
		import("elkjs/lib/elk-api.js"),
		import("elkjs/lib/elk-worker.min.js?url"),
	])
		.then(([{ default: ELK }, { default: workerUrl }]) => {
			const elk = new ELK({ workerUrl });
			const layout: ElkLayout = (graph: ElkNode) => elk.layout(graph);
			return layout;
		})
		.catch((error: unknown) => {
			loading = undefined;
			throw error;
		});
	return loading as Promise<ElkLayout>;
}
