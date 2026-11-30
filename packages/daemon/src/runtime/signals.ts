import { constants } from "node:os";
import { hot } from "./hot";

export const STOP_WITHIN_MS = 2_000;

async function boundedStop(stop: () => Promise<unknown>): Promise<void> {
	await Promise.race([stop(), Bun.sleep(STOP_WITHIN_MS)]).catch(() => {});
}

const STOP_WAIT_SAID_AFTER_MS = 3_000;

export function lastingStop(
	stopSlots: () => Promise<void>,
): () => Promise<void> {
	return () =>
		boundedStop(() => {
			const before = hot.nightshiftStopping ?? Promise.resolve();
			hot.nightshiftStopping = before.then(stopSlots);
			return hot.nightshiftStopping;
		});
}

export async function afterStops(): Promise<void> {
	const stopping = hot.nightshiftStopping;
	if (!stopping) return;
	const said = setTimeout(() => {
		console.log(
			"Night Shift waits until the Night Shift before it has stopped.",
		);
	}, STOP_WAIT_SAID_AFTER_MS);
	try {
		await stopping;
	} finally {
		clearTimeout(said);
	}
}

export function stopOnSignals(
	stop: () => Promise<void>,
	stopNow: () => void,
): void {
	const registered = hot.nightshiftStop !== undefined;
	hot.nightshiftStop = stop;
	hot.nightshiftStopNow = stopNow;
	if (registered) return;
	const exit = (code: number) => {
		try {
			hot.nightshiftStopNow?.();
		} finally {
			process.exit(code);
		}
	};
	let stopping = false;
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
		process.on(signal, () => {
			if (stopping) return exit(128 + constants.signals[signal]);
			stopping = true;
			void (hot.nightshiftStop?.() ?? Promise.resolve())
				.catch(() => {})
				.finally(() => exit(0));
		});
	}
}
