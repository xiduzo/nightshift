import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { isRecord } from "@nightshift/flows";
import type { ProcessIdentity, ProcessRow } from "./process-table";

const COMMANDS_KEPT = 4;

export type Recorded = {
	leader: number;
	startedAt: string;
	commands: string[];
};

type Kept = {
	nightshiftProcessRecord?: {
		owner: string;
		file?: string;
		live: Map<number, Recorded>;
		saveWaits: boolean;
		saveFailed: boolean;
	};
};

const kept = globalThis as Kept;
kept.nightshiftProcessRecord ??= {
	owner: randomUUID(),
	live: new Map(),
	saveWaits: false,
	saveFailed: false,
};
const record = kept.nightshiftProcessRecord;

function saved(file: string): { owner: unknown; processes: unknown } {
	try {
		const value: unknown = JSON.parse(readFileSync(file, "utf8"));
		if (isRecord(value))
			return { owner: value.owner, processes: value.processes };
	} catch {}
	return { owner: undefined, processes: undefined };
}

function save(): void {
	if (!record.file) return;
	try {
		const draft = `${record.file}.tmp`;
		writeFileSync(
			draft,
			JSON.stringify({
				owner: record.owner,
				processes: [...record.live.values()],
			}),
			{ mode: 0o600 },
		);
		renameSync(draft, record.file);
		record.saveFailed = false;
	} catch (error) {
		if (!record.saveFailed) {
			console.warn(
				"[agents] the record of the agent processes was not saved:",
				error,
			);
		}
		record.saveFailed = true;
	}
}

function saveOwn(): void {
	if (!record.file) return;
	const { owner } = saved(record.file);
	if (typeof owner === "string" && owner !== record.owner) {
		record.file = undefined;
		return;
	}
	save();
}

function saveSoon(): void {
	if (!record.file || record.saveWaits) return;
	record.saveWaits = true;
	const timer = setTimeout(() => {
		record.saveWaits = false;
		saveOwn();
	}, 0);
	timer.unref();
}

export function recordsProcesses(): boolean {
	return record.file !== undefined;
}

export function processStarted(leader: number, now: ProcessIdentity): void {
	const before = record.live.get(leader);
	if (before?.startedAt !== now.startedAt) {
		record.live.set(leader, {
			leader,
			startedAt: now.startedAt,
			commands: [now.command],
		});
	} else if (before.commands.includes(now.command)) {
		return;
	} else {
		before.commands = [...before.commands, now.command].slice(-COMMANDS_KEPT);
	}
	saveOwn();
}

export function processEnded(leader: number): void {
	if (record.live.delete(leader)) saveSoon();
}

export function recordedByAnEarlierStart(file: string): Recorded[] {
	const { owner, processes } = saved(file);
	if (owner === record.owner || !Array.isArray(processes)) return [];
	return processes.flatMap((one) => {
		if (!isRecord(one)) return [];
		const { leader, startedAt, commands } = one;
		return typeof leader === "number" &&
			Number.isInteger(leader) &&
			leader > 1 &&
			typeof startedAt === "string" &&
			startedAt !== "" &&
			Array.isArray(commands)
			? [
					{
						leader,
						startedAt,
						commands: commands.filter((text) => typeof text === "string"),
					},
				]
			: [];
	});
}

export function sameStart(entry: Recorded, row: ProcessRow): boolean {
	return (
		row.pid === entry.leader &&
		row.pid !== process.pid &&
		row.pgid === row.pid &&
		row.startedAt === entry.startedAt
	);
}

const HANDS_OVER = /^\S*sh -c (?:exec )?(.+)$/s;

function plain(command: string): string {
	return command
		.replace(/['"\\]/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

function handsOverTo(recorded: string, now: string): boolean {
	const handed = HANDS_OVER.exec(recorded)?.[1];
	return handed !== undefined && plain(handed) === plain(now);
}

export function sameCommand(
	entry: Recorded,
	now: ProcessIdentity | undefined,
): boolean {
	return (
		now !== undefined &&
		now.command !== "" &&
		now.startedAt === entry.startedAt &&
		entry.commands.some(
			(recorded) =>
				recorded === now.command || handsOverTo(recorded, now.command),
		)
	);
}

export function keepProcessRecordIn(file: string): void {
	record.file = file;
	save();
}
