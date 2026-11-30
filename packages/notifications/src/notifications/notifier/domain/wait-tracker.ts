import { deviceWaitKey, parseDeviceWaitKey } from "../../../contract";
import type { NotifierFact } from "./facts";

export type StartedWait = {
	key: string;
	runId: string;
	stepId: string;
	deviceName: string | null;
};

export type WaitChanges = {
	started: StartedWait[];
	ended: string[];
};

export type WaitTracker = {
	apply(
		spaceId: string,
		facts: readonly NotifierFact[],
		at: number,
	): WaitChanges;
	due(at: number): { spaceId: string; key: string }[];
	track(spaceId: string, key: string): void;
};

export const WAIT_GRACE_MS = 10_000;

type Known = { spaceId: string; runId: string; endedAt: number | null };

export function createWaitTracker(graceMs = WAIT_GRACE_MS): WaitTracker {
	const known = new Map<string, Known>();

	return {
		apply(spaceId, facts, at) {
			const started: StartedWait[] = [];
			const ended: string[] = [];
			const fresh = new Set<string>();
			const end = (key: string) => {
				if (!known.delete(key)) return;
				if (!fresh.delete(key)) ended.push(key);
			};
			for (const fact of facts) {
				if (fact.kind === "run-ended") {
					for (const [key, wait] of known) {
						if (wait.runId === fact.runId) end(key);
					}
					continue;
				}
				if (
					fact.kind !== "wait-started" &&
					fact.kind !== "wait-ended" &&
					fact.kind !== "step-ended"
				) {
					continue;
				}
				const key = deviceWaitKey({ runId: fact.runId, stepId: fact.stepId });
				const wait = known.get(key);
				if (fact.kind === "wait-started") {
					if (fact.reason !== "device-offline") {
						end(key);
					} else if (wait) {
						wait.endedAt = null;
					} else {
						known.set(key, { spaceId, runId: fact.runId, endedAt: null });
						fresh.add(key);
						started.push({
							key,
							runId: fact.runId,
							stepId: fact.stepId,
							deviceName: fact.deviceName,
						});
					}
				} else if (fact.kind === "wait-ended") {
					if (wait) wait.endedAt = at;
				} else {
					end(key);
				}
			}
			return {
				started: started.filter((wait) => fresh.has(wait.key)),
				ended,
			};
		},

		due(at) {
			const due: { spaceId: string; key: string }[] = [];
			for (const [key, wait] of known) {
				if (wait.endedAt === null || at - wait.endedAt < graceMs) continue;
				known.delete(key);
				due.push({ spaceId: wait.spaceId, key });
			}
			return due;
		},

		track(spaceId, key) {
			const wait = parseDeviceWaitKey(key);
			if (!wait || known.has(key)) return;
			known.set(key, { spaceId, runId: wait.runId, endedAt: null });
		},
	};
}
