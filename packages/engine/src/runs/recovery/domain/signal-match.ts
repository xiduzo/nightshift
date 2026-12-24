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

export type Hearing = "takes" | "other-key" | "no-rule" | "not-waiting";

export async function hears(
	sleep: SignalSleep | null,
	signal: ProjectSignal,
): Promise<Hearing> {
	if (sleep?.signal !== signal.name) return "not-waiting";
	if (!waitsFor(sleep, signal)) return "other-key";
	if (sleep.signalRules.length === 0) return "takes";
	return (await signalOutcome(sleep.signalRules, signal.data)) !== null
		? "takes"
		: "no-rule";
}

export type SignalTally = {
	woke: number;
	otherKey: number;
	noRule: number;
	elsewhere: number;
	gone: number;
	failed: number;
};

export function refuseUnlessWaiting(
	signal: ProjectSignal,
): (run: { sleep: SignalSleep | null }) => void {
	return (run) => {
		if (!waitsFor(run.sleep, signal)) {
			throw new RunRefusal("wrong-signal", NOT_WAITING);
		}
	};
}
