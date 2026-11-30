import { ORPCError } from "@orpc/client";

import type {
	RunStatus,
	RunStreamItem,
	StepSummary,
	TranscriptEntry,
} from "../types";

export type RunStreamConnection =
	| "connecting"
	| "live"
	| "reconnecting"
	| "not-found";

function isRunNotFound(error: unknown): boolean {
	return (
		error instanceof ORPCError && error.defined && error.code === "NOT_FOUND"
	);
}

export type RunWatchClient = {
	runs: {
		watch: (
			input: { runId: string; afterSeq?: number },
			options: { signal: AbortSignal },
		) => Promise<AsyncIterable<RunStreamItem>>;
	};
};

export type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

export type FollowRunOptions = {
	client: RunWatchClient;
	runId: string;
	afterSeq?: number;
	signal: AbortSignal;
	onEntry: (entry: TranscriptEntry) => void;
	onStep: (step: StepSummary) => void;
	onStatus: (status: RunStatus) => void;
	onConnection?: (connection: RunStreamConnection) => void;
	wait?: Wait;
};

const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 15_000;

export function retryDelay(attempt: number): number {
	return Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS);
}

export const waitFor: Wait = (ms, signal) =>
	new Promise<void>((resolve) => {
		if (signal.aborted) return resolve();
		const timer = setTimeout(done, ms);
		function done() {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		}
		signal.addEventListener("abort", done, { once: true });
	});

export async function followRun({
	client,
	runId,
	afterSeq,
	signal,
	onEntry,
	onStep,
	onStatus,
	onConnection,
	wait = waitFor,
}: FollowRunOptions): Promise<void> {
	let lastSeq: number | undefined = afterSeq;
	let attempt = 0;
	onConnection?.("connecting");
	while (!signal.aborted) {
		try {
			const stream = await client.runs.watch(
				{ runId, afterSeq: lastSeq },
				{ signal },
			);
			onConnection?.("live");
			for await (const item of stream) {
				attempt = 0;
				switch (item.kind) {
					case "transcript":
						if (lastSeq !== undefined && item.entry.seq <= lastSeq) break;
						lastSeq = item.entry.seq;
						onEntry(item.entry);
						break;
					case "step":
						onStep(item.step);
						break;
					case "status":
						onStatus(item.status);
						break;
				}
			}
		} catch (error) {
			if (isRunNotFound(error) && !signal.aborted) {
				onConnection?.("not-found");
				return;
			}
		}
		if (signal.aborted) return;
		onConnection?.("reconnecting");
		const delay = retryDelay(attempt);
		attempt += 1;
		await wait(delay, signal);
	}
}
