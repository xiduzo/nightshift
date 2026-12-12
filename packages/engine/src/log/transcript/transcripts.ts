import { closeSync, existsSync, mkdirSync, openSync, writeSync } from "node:fs";
import { type FileHandle, open, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { TranscriptEntry } from "./step-events";

export type RunFiles = {
	transcript(stepId: string): string;
	transcriptToRead(stepId: string, rowPath: string): string;
	commandLog(stepId: string): string;
	serviceLog(stepId: string): string;
};

export function runFiles(dataDir: string, runId: string): RunFiles {
	return {
		transcript: (stepId) => transcriptPath(dataDir, runId, stepId),
		transcriptToRead: (stepId, rowPath) =>
			transcriptToRead(dataDir, runId, stepId, rowPath),
		commandLog: (stepId) => commandLogPath(dataDir, runId, stepId),
		serviceLog: (stepId) => serviceLogPath(dataDir, runId, stepId),
	};
}

const transcriptsDir = (dataDir: string) => join(dataDir, "transcripts");
const logsDir = (dataDir: string) => join(dataDir, "logs");

export function runFileRoots(dataDir: string): string[] {
	return [transcriptsDir(dataDir), logsDir(dataDir)];
}

export function transcriptPath(
	dataDir: string,
	runId: string,
	stepId: string,
): string {
	return join(transcriptsDir(dataDir), runId, `${stepId}.ndjson`);
}

export function transcriptToRead(
	dataDir: string,
	runId: string,
	stepId: string,
	rowPath: string,
): string {
	const own = transcriptPath(dataDir, runId, stepId);
	if (rowPath === "" || rowPath === own || existsSync(own)) return own;
	return existsSync(rowPath) ? rowPath : own;
}

export function commandLogPath(
	dataDir: string,
	runId: string,
	stepId: string,
): string {
	return join(logsDir(dataDir), runId, `${stepId}.log`);
}

export function serviceLogPath(
	dataDir: string,
	runId: string,
	stepId: string,
): string {
	return join(logsDir(dataDir), runId, `${stepId}.service.log`);
}

export async function readTranscriptFile(
	path: string,
): Promise<TranscriptEntry[]> {
	let text: string;
	try {
		text = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
	return parseTranscript(text);
}

const TAIL_BYTES = 64 * 1024;

export async function lastEntryAt(path: string): Promise<number | null> {
	let file: FileHandle;
	try {
		file = await open(path, "r");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
	try {
		const { size } = await file.stat();
		const start = Math.max(0, size - TAIL_BYTES);
		const tail = Buffer.alloc(size - start);
		await file.read(tail, 0, tail.length, start);
		let text = tail.toString("utf8");
		if (start > 0) text = text.slice(text.indexOf("\n") + 1);
		const last = parseTranscript(text).at(-1);
		if (last || start === 0) return last?.at ?? null;
	} finally {
		await file.close();
	}
	return (await readTranscriptFile(path)).at(-1)?.at ?? null;
}

const HEAD_BYTES = 64 * 1024;

export async function firstWorktreeTree(path: string): Promise<string | null> {
	let file: FileHandle;
	try {
		file = await open(path, "r");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
	try {
		const head = Buffer.alloc(HEAD_BYTES);
		const { bytesRead } = await file.read(head, 0, HEAD_BYTES, 0);
		const text = head.subarray(0, bytesRead).toString("utf8");
		for (const { event } of parseTranscript(text)) {
			if (event.type === "worktree-snapshot") return event.tree;
		}
		return null;
	} finally {
		await file.close();
	}
}

export function parseTranscript(text: string): TranscriptEntry[] {
	const entries: TranscriptEntry[] = [];
	for (const line of text.split("\n")) {
		if (!line) continue;
		try {
			const entry = JSON.parse(line) as TranscriptEntry;
			if (typeof entry.seq === "number") entries.push(entry);
		} catch {}
	}
	return entries;
}

export async function readRunTranscript(
	paths: readonly string[],
): Promise<TranscriptEntry[]> {
	const files = await Promise.all(paths.map(readTranscriptFile));
	return files.flat().sort((a, b) => a.seq - b.seq);
}

export function openTranscriptWriter(path: string) {
	mkdirSync(dirname(path), { recursive: true });
	let fd: number | null = openSync(path, "a");
	return {
		append(entry: TranscriptEntry): void {
			if (fd === null) throw new Error(`Transcript ${path} is closed.`);
			writeSync(fd, `${JSON.stringify(entry)}\n`);
		},
		close(): void {
			if (fd === null) return;
			closeSync(fd);
			fd = null;
		},
	};
}
