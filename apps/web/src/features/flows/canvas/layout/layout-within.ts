import type { Elk } from "./elk";
import type { ElkLayout } from "./elk-graph";

export type LayoutStop = "cancelled" | "too-slow";

export class LayoutStopped extends Error {
	constructor(readonly reason: LayoutStop) {
		super(`The layout stopped: ${reason}`);
	}
}

export function layoutWithin<T>(
	elk: Elk,
	work: (layout: ElkLayout) => Promise<T>,
	{ signal, budgetMs }: { signal: AbortSignal; budgetMs: number },
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		let settled = false;
		const settle = () => {
			settled = true;
			clearTimeout(timer);
			signal.removeEventListener("abort", cancel);
		};
		const stop = (reason: LayoutStop) => {
			if (settled) return;
			settle();
			reject(new LayoutStopped(reason));
			elk.stop();
		};
		const cancel = () => stop("cancelled");
		const timer = setTimeout(() => stop("too-slow"), budgetMs);
		if (signal.aborted) return cancel();
		signal.addEventListener("abort", cancel, { once: true });
		work(elk.layout).then(
			(value) => {
				if (settled) return;
				settle();
				resolve(value);
			},
			(error: unknown) => {
				if (settled) return;
				settle();
				reject(error);
			},
		);
	});
}
