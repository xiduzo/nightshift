import type { Database } from "@nightshift/db";
import { step } from "@nightshift/db/schema";
import { now } from "@nightshift/time";
import { eq } from "drizzle-orm";
import {
	openTranscriptWriter,
	type RunBus,
	type RunLog,
	readRunTranscript,
	type StepEvent,
	type TranscriptEntry,
} from "../../log";

export type Recorder = {
	record(sessionId: string | null, event: StepEvent): TranscriptEntry;
	close(): void;
};

export type Recorders = ReturnType<typeof createRecorders>;

export function createRecorders(input: {
	db: Database;
	bus: RunBus;
	log: Pick<RunLog, "files">;
}) {
	const { db, bus, log } = input;
	const lastSeqs = new Map<string, number>();
	const movedSeqs = new Map<string, number>();

	async function lastSeqOf(runId: string): Promise<number> {
		const known = lastSeqs.get(runId);
		if (known !== undefined) return known;
		const rows = await db
			.select({ id: step.id, transcriptPath: step.transcriptPath })
			.from(step)
			.where(eq(step.runId, runId));
		const entries = await readRunTranscript(
			rows.map((r) =>
				log.files(runId).transcriptToRead(r.id, r.transcriptPath),
			),
		);
		const last = entries.at(-1)?.seq ?? 0;
		const current = Math.max(
			last,
			lastSeqs.get(runId) ?? 0,
			movedSeqs.get(runId) ?? 0,
		);
		lastSeqs.set(runId, current);
		movedSeqs.delete(runId);
		return current;
	}

	return {
		continueAfter(runId: string, seq: number): void {
			const known = lastSeqs.get(runId);
			if (known !== undefined) lastSeqs.set(runId, Math.max(known, seq));
			else movedSeqs.set(runId, Math.max(movedSeqs.get(runId) ?? 0, seq));
		},
		async open(runId: string, stepId: string): Promise<Recorder> {
			await lastSeqOf(runId);
			const writer = openTranscriptWriter(log.files(runId).transcript(stepId));
			return {
				record(sessionId, stepEvent) {
					const seq = (lastSeqs.get(runId) ?? 0) + 1;
					lastSeqs.set(runId, seq);
					const entry: TranscriptEntry = {
						seq,
						stepId,
						sessionId,
						at: now(),
						event: stepEvent,
					};
					writer.append(entry);
					bus.publish(runId, { kind: "transcript", entry });
					return entry;
				},
				close: () => writer.close(),
			};
		},
	};
}
