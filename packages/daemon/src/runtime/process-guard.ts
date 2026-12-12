import { exitAfterAgents } from "./agent-exit";

type Guard = {
	exitOnUncaughtException: boolean;
	onCrash: (() => void) | null;
};

const installed = globalThis as { nightshiftGuard?: Guard };

export function guardProcess(
	options: { exitOnUncaughtException?: boolean } = {},
): void {
	let guard = installed.nightshiftGuard;
	if (!guard) {
		const created: Guard = { exitOnUncaughtException: false, onCrash: null };
		process.on("unhandledRejection", (reason) => {
			console.error(
				"UNHANDLED REJECTION: a promise failed and nothing handled it. Night Shift keeps running.",
				reason,
			);
		});
		process.on("uncaughtException", (error) => {
			created.onCrash?.();
			if (created.exitOnUncaughtException) {
				console.error("UNCAUGHT EXCEPTION: exiting with code 1.", error);
				exitAfterAgents(1);
				return;
			}
			console.error(
				"UNCAUGHT EXCEPTION: nothing caught this error. Night Shift keeps running.",
				error,
			);
		});
		installed.nightshiftGuard = created;
		guard = created;
	}
	if (options.exitOnUncaughtException !== undefined) {
		guard.exitOnUncaughtException = options.exitOnUncaughtException;
	}
}

export function onProcessCrashed(listener: (() => void) | null): void {
	const guard = installed.nightshiftGuard;
	if (!guard) return;
	guard.onCrash = listener;
}
