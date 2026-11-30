import type {
	Derive,
	RunBus,
	RunLog,
	RunRow,
	TranscriptEntry,
} from "../../../../log";
import {
	deriveSteps,
	type RunStreamItem,
	runFacts,
	type StepTranscript,
} from "../../../../read";
import type { RunStatus } from "../../../../run-status";
import { type DeviceNamer, stepOf, toStepSummary } from "./run-pages";
import { followRunTranscript, type StepEntries } from "./run-transcript";

export type RunWatchPorts = {
	log: Pick<RunLog, "derive" | "events">;
	bus: RunBus;
	stepEntries: StepEntries;
	ownEntries(step: {
		spaceId: string;
		runId: string;
		stepId: string;
	}): Promise<TranscriptEntry[]>;
	namer(spaceId: string, ids: readonly (string | null)[]): Promise<DeviceNamer>;
};

async function one<T>(
	log: Pick<RunLog, "derive">,
	runId: string,
	fn: Derive<T>,
): Promise<T> {
	return (await log.derive([runId], fn)).get(runId) as T;
}

export async function savedTranscript(
	ports: RunWatchPorts,
	row: RunRow,
	stepId: string,
	signal: AbortSignal,
): Promise<StepTranscript> {
	const step = stepOf(await one(ports.log, row.id, deriveSteps), stepId);
	const at = { spaceId: row.spaceId, runId: row.id, stepId };
	if (step.endedAt === null) {
		return { entries: await ports.ownEntries(at), holds: "so-far" };
	}
	const entries: TranscriptEntry[] = [];
	for await (const entry of ports.stepEntries(at, 0, signal)) {
		entries.push(entry);
	}
	return { entries, holds: signal.aborted ? "cut" : "whole" };
}

export async function* watchRun(
	ports: RunWatchPorts,
	runRow: RunRow,
	signal: AbortSignal,
	afterSeq: number,
): AsyncGenerator<RunStreamItem> {
	const { log, bus } = ports;
	const runId = runRow.id;
	if (signal.aborted) return;

	const queue: (
		| { kind: "transcript"; entry: TranscriptEntry }
		| { kind: "status-changed" }
		| { kind: "step-changed"; stepId: string }
		| { kind: "error"; error: unknown }
	)[] = [];
	let wakeWatcher: (() => void) | null = null;
	const notify = () => {
		const resolve = wakeWatcher;
		wakeWatcher = null;
		resolve?.();
	};
	const unsubscribe = bus.subscribe(runId, (item) => {
		if (item.kind === "transcript") return;
		queue.push(item);
		notify();
	});
	const transcript = new AbortController();
	const stopTranscript = () => {
		transcript.abort();
		notify();
	};
	signal.addEventListener("abort", stopTranscript, { once: true });

	try {
		await log.events(runId);
		let lastStatus: RunStatus = (await one(log, runId, runFacts)).status;
		yield { kind: "status", status: lastStatus };

		const steps = [...(await one(log, runId, deriveSteps))];
		let deviceOf = await ports.namer(runRow.spaceId, [
			runRow.walkerId,
			...steps.map((s) => s.deviceId),
		]);
		for (const derived of steps) {
			if (signal.aborted) return;
			yield { kind: "step", step: toStepSummary(derived, deviceOf) };
		}

		void (async () => {
			try {
				for await (const entry of followRunTranscript(
					{ log, bus, stepEntries: ports.stepEntries },
					runRow,
					afterSeq,
					transcript.signal,
				)) {
					queue.push({ kind: "transcript", entry });
					notify();
				}
			} catch (error) {
				if (transcript.signal.aborted) return;
				queue.push({ kind: "error", error });
				notify();
			}
		})();

		while (!signal.aborted) {
			const item = queue.shift();
			if (!item) {
				await new Promise<void>((resolve) => {
					wakeWatcher = resolve;
				});
				continue;
			}
			if (item.kind === "transcript") {
				yield item;
			} else if (item.kind === "error") {
				throw item.error;
			} else if (item.kind === "step-changed") {
				const current = (await one(log, runId, deriveSteps)).find(
					(s) => s.id === item.stepId,
				);
				if (current) {
					if (
						current.deviceId !== null &&
						!steps.some((s) => s.deviceId === current.deviceId)
					) {
						steps.push(current);
						deviceOf = await ports.namer(runRow.spaceId, [
							runRow.walkerId,
							...steps.map((s) => s.deviceId),
						]);
					}
					yield { kind: "step", step: toStepSummary(current, deviceOf) };
				}
			} else {
				const status = (await one(log, runId, runFacts)).status;
				if (status !== lastStatus) {
					lastStatus = status;
					yield { kind: "status", status };
				}
			}
		}
	} finally {
		unsubscribe();
		transcript.abort();
		signal.removeEventListener("abort", stopTranscript);
	}
}
