import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, rm, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { Refusal } from "@nightshift/refusal";
import { asDate } from "@nightshift/time";
import { HostUnreachableError } from "../contract";
import { type CopyStamp, stampHolds } from "../log";
import { writeWhole } from "./write-whole";

export type WalkRef =
	| { kind: "checkpoint"; spaceId: string; runId: string }
	| {
			kind: "transcript" | "log";
			spaceId: string;
			runId: string;
			stepId: string;
	  };

export type WalkFile = { ref: WalkRef; content: string; stamp?: CopyStamp };

export type ContentRef = { kind: "content"; spaceId: string; sha256: string };
export type ContentFile = { ref: ContentRef; content: Uint8Array };

export type KeptContent = { spaceId: string; sha256: string; keptAt: number };

export type ArchivedRun = { runId: string; changedAt: number };

export type ArchiveRef = WalkRef | ContentRef;
export type ArchiveEntry = WalkFile | ContentFile;

export type ArchiveHost = {
	archivePut(entry: ArchiveEntry): Promise<boolean>;
	archiveGet(ref: ArchiveRef): Promise<string | Uint8Array | null>;
};

export type SpaceArchive = ReturnType<typeof createSpaceArchive>;

const SEGMENT = /^[\w-]{1,128}$/;
const KNOWLEDGE = "knowledge";
const SHA256 = /^[0-9a-f]{64}$/;

export function sha256Of(content: Uint8Array): string {
	return createHash("sha256").update(content).digest("hex");
}

export async function sha256OfFile(path: string): Promise<string> {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(path)) hash.update(chunk);
	return hash.digest("hex");
}

function pathOf(dataDir: string, ref: ArchiveRef): string {
	const segments =
		ref.kind === "content"
			? [ref.spaceId]
			: ref.kind === "checkpoint"
				? [ref.spaceId, ref.runId]
				: [ref.spaceId, ref.runId, ref.stepId];
	for (const segment of segments) {
		if (!SEGMENT.test(segment)) throw new Error(`"${segment}" is not an id.`);
	}
	const space = join(dataDir, "archive", ref.spaceId);
	if (ref.kind === "content") {
		if (!SHA256.test(ref.sha256)) {
			throw new Error(`"${ref.sha256}" is not a hash.`);
		}
		return join(space, KNOWLEDGE, ref.sha256);
	}
	if (ref.kind === "checkpoint") {
		return join(space, ref.runId, "checkpoint.json");
	}
	const extension = ref.kind === "log" ? "log" : "ndjson";
	return join(space, ref.runId, `${ref.stepId}.${extension}`);
}

const stampOf = (path: string) => `${path}.stamp`;

const changing = new Map<string, Promise<void>>();

function oneAtATime(path: string, change: () => Promise<void>): Promise<void> {
	const next = (changing.get(path) ?? Promise.resolve()).then(change, change);
	changing.set(path, next);
	const forget = () => {
		if (changing.get(path) === next) changing.delete(path);
	};
	next.then(forget, forget);
	return next;
}

async function readOrNull(path: string): Promise<Buffer | null> {
	try {
		return await readFile(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}

async function lastChangeIn(dir: string): Promise<number | null> {
	const info = await stat(dir).catch(() => null);
	if (!info?.isDirectory()) return null;
	let last = info.mtimeMs;
	for (const name of await readdir(dir).catch(() => [] as string[])) {
		const file = await stat(join(dir, name)).catch(() => null);
		if (file) last = Math.max(last, file.mtimeMs);
	}
	return last;
}

function parseStamp(text: string): CopyStamp | null {
	try {
		const { opening, ended } = JSON.parse(text) as Partial<CopyStamp>;
		if (typeof opening === "number" && typeof ended === "boolean") {
			return { opening, ended };
		}
	} catch {}
	return null;
}

export function createSpaceArchive(dataDir: string) {
	let host: ArchiveHost | null = null;

	function readHere(ref: ContentRef): Promise<Uint8Array | null>;
	function readHere(
		ref: WalkRef,
		known: CopyStamp | null,
	): Promise<string | null>;
	function readHere(
		ref: ArchiveRef,
		known?: CopyStamp | null,
	): Promise<string | Uint8Array | null>;
	async function readHere(
		ref: ArchiveRef,
		known: CopyStamp | null = null,
	): Promise<string | Uint8Array | null> {
		const path = pathOf(dataDir, ref);
		if (ref.kind === "content") {
			const content = await readOrNull(path);
			return content && new Uint8Array(content);
		}
		if (ref.kind !== "checkpoint") {
			const text = await readOrNull(stampOf(path));
			const stamp = text === null ? undefined : parseStamp(text.toString());
			if (stamp === null || !stampHolds(stamp, known)) return null;
		}
		return (await readOrNull(path))?.toString("utf8") ?? null;
	}

	async function writeHere(entry: ArchiveEntry): Promise<void> {
		const path = pathOf(dataDir, entry.ref);
		if (entry.ref.kind === "content") {
			const { content } = entry as ContentFile;
			if (sha256Of(content) !== entry.ref.sha256) {
				throw new Refusal(
					"invalid",
					"The content does not have the hash it names.",
				);
			}
			return oneAtATime(path, async () => {
				if (await stat(path).catch(() => null)) {
					const now = asDate();
					await utimes(path, now, now).catch(() => {});
					return;
				}
				await writeWhole(path, content);
			});
		}
		const { ref, content, stamp } = entry as WalkFile;
		return oneAtATime(path, async () => {
			if (!stamp) await rm(stampOf(path), { force: true });
			await writeWhole(path, content);
			if (stamp && ref.kind !== "checkpoint") {
				await writeWhole(stampOf(path), JSON.stringify(stamp));
			}
		});
	}

	function dropHere(ref: WalkRef): Promise<undefined>;
	function dropHere(
		ref: ContentRef,
		options: { keptBefore: number },
	): Promise<boolean>;
	async function dropHere(
		ref: ArchiveRef,
		options?: { keptBefore: number },
	): Promise<boolean | undefined> {
		const path = pathOf(dataDir, ref);
		if (ref.kind === "content") {
			const keptBefore = options?.keptBefore ?? 0;
			let dropped = false;
			await oneAtATime(path, async () => {
				const info = await stat(path).catch(() => null);
				if (!info || info.mtimeMs >= keptBefore) return;
				await rm(path, { force: true });
				dropped = true;
			});
			return dropped;
		}
		await oneAtATime(path, async () => {
			await rm(path, { force: true });
			await rm(stampOf(path), { force: true });
		});
		return undefined;
	}

	async function contentsHere(): Promise<KeptContent[]> {
		const root = join(dataDir, "archive");
		const spaces = await readdir(root).catch(() => [] as string[]);
		const kept: KeptContent[] = [];
		for (const spaceId of spaces) {
			if (!SEGMENT.test(spaceId)) continue;
			const dir = join(root, spaceId, KNOWLEDGE);
			const names = await readdir(dir).catch(() => [] as string[]);
			for (const sha256 of names) {
				if (!SHA256.test(sha256)) continue;
				const info = await stat(join(dir, sha256)).catch(() => null);
				if (info?.isFile())
					kept.push({ spaceId, sha256, keptAt: info.mtimeMs });
			}
		}
		return kept;
	}

	async function spacesHere(): Promise<string[]> {
		const names = await readdir(join(dataDir, "archive")).catch(
			() => [] as string[],
		);
		return names.filter((name) => SEGMENT.test(name));
	}

	async function runsHere(): Promise<ArchivedRun[]> {
		const runs = new Map<string, number>();
		for (const spaceId of await spacesHere()) {
			const space = join(dataDir, "archive", spaceId);
			for (const runId of await readdir(space).catch(() => [] as string[])) {
				if (runId === KNOWLEDGE || !SEGMENT.test(runId)) continue;
				const changedAt = await lastChangeIn(join(space, runId));
				if (changedAt === null) continue;
				runs.set(runId, Math.max(changedAt, runs.get(runId) ?? 0));
			}
		}
		return [...runs].map(([runId, changedAt]) => ({ runId, changedAt }));
	}

	async function dropRunHere(runId: string): Promise<void> {
		if (runId === KNOWLEDGE || !SEGMENT.test(runId)) {
			throw new Error(`"${runId}" is not an id.`);
		}
		for (const spaceId of await spacesHere()) {
			await rm(join(dataDir, "archive", spaceId, runId), {
				recursive: true,
				force: true,
			});
		}
	}

	function read(ref: ContentRef): Promise<Uint8Array | null>;
	function read(ref: WalkRef, known: CopyStamp | null): Promise<string | null>;
	async function read(
		ref: ArchiveRef,
		known: CopyStamp | null = null,
	): Promise<string | Uint8Array | null> {
		const local = await readHere(ref, known);
		if (local !== null || !host) return local;
		const fetched = await host.archiveGet(ref);
		if (ref.kind === "content") {
			if (
				!(fetched instanceof Uint8Array) ||
				sha256Of(fetched) !== ref.sha256
			) {
				return null;
			}
			await writeHere({ ref, content: fetched });
			return fetched;
		}
		if (typeof fetched !== "string") return null;
		if (ref.kind !== "checkpoint" && known?.ended) {
			await writeHere({ ref, content: fetched, stamp: known });
		}
		return fetched;
	}

	return {
		here: {
			read: readHere,
			write: writeHere,
			drop: dropHere,
			contents: contentsHere,
			runs: runsHere,
			dropRun: dropRunHere,
		},
		read,
		async put(entry: ArchiveEntry): Promise<void> {
			const content = entry.ref.kind === "content";
			if (content) await writeHere(entry);
			if (!host) throw new HostUnreachableError();
			if (!(await host.archivePut(entry)) && !content) await writeHere(entry);
		},
		connect(hosts: ArchiveHost): void {
			host = hosts;
		},
	};
}
