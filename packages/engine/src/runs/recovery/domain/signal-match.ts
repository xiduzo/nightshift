import { type JsonValue, signalOutcome } from "@nightshift/flows";
import { RunRefusal } from "../../../run-status";

export type ProjectSignal = {
	name: string;
	key: string | null;
	data: JsonValue;
};

export type SignalSleep = {
	signal: string | null;
	signalKey: string | null;
	signalRules: readonly { outcome: string; when: string }[];
};

export const NOT_WAITING = "This run does not wait for that signal.";

export function waitsFor(
	sleep: SignalSleep | null,
	signal: ProjectSignal,
): boolean {
	return (
		sleep?.signal === signal.name &&
		(sleep.signalKey === null || sleep.signalKey === signal.key)
	);
}

export async function takes(
	sleep: SignalSleep | null,
	signal: ProjectSignal,
): Promise<boolean> {
	if (!sleep || !waitsFor(sleep, signal)) return false;
	if (sleep.signalRules.length === 0) return true;
	return (await signalOutcome(sleep.signalRules, signal.data)) !== null;
}

export function refuseUnlessWaiting(
	signal: ProjectSignal,
): (run: { sleep: SignalSleep | null }) => void {
	return (run) => {
		if (!waitsFor(run.sleep, signal)) {
			throw new RunRefusal("wrong-signal", NOT_WAITING);
		}
	};
}
