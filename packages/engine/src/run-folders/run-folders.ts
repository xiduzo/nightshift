import type { Dirent } from "node:fs";
import { lstat, mkdir, readdir, realpath, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Refusal } from "@nightshift/refusal";

export type RunFolders = ReturnType<typeof createRunFolders>;

export const RUN_FILES_MAX = 1_000;

export type RunFile = {
	path: string;
	size: number;
	modifiedAt: number;
};

export type RunFolderList = {
	files: RunFile[];
	more: boolean;
};

export const NOT_A_RUN_FILE = "That is not a file of this run.";

export function noRunFolders(deviceName: string): string {
	return `${deviceName} cannot run projects without a folder.`;
}

const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

const HIDDEN = ".git";

export function folderPathParts(relative: string): string[] | null {
	const parts = relative.split("/");
	const bad = parts.some(
		(part) =>
			part === "" ||
			part === "." ||
			part === ".." ||
			part === HIDDEN ||
			part.includes("\0"),
	);
	return bad ? null : parts;
}

export type FolderEntry =
	| { kind: "file"; path: string; size: number; modifiedAt: number }
	| { kind: "missing" }
	| { kind: "link" }
	| { kind: "other" };

export async function entryUnder(
	root: string,
	parts: readonly string[],
): Promise<FolderEntry> {
	let real: string;
	try {
		real = await realpath(join(root, ...parts));
	} catch {
		const info = await lstat(join(root, ...parts)).catch(() => null);
		return info?.isSymbolicLink() ? { kind: "link" } : { kind: "missing" };
	}
	try {
		if (real !== join(await realpath(root), ...parts)) return { kind: "link" };
		const info = await lstat(real);
		if (!info.isFile()) return { kind: "other" };
		return {
			kind: "file",
			path: real,
			size: info.size,
			modifiedAt: info.mtimeMs,
		};
	} catch {
		return { kind: "missing" };
	}
}

async function entriesOf(folder: string): Promise<Dirent[]> {
	try {
		const entries = await readdir(folder, { withFileTypes: true });
		return entries.sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
	} catch {
		return [];
	}
}

async function walk(
	root: string,
	limit: number,
): Promise<{ files: string[]; folders: string[]; more: boolean }> {
	const files: string[] = [];
	const folders: string[] = [];
	const queue = [""];
	let seen = 0;
	for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
		for (const entry of await entriesOf(join(root, next))) {
			if (entry.name === HIDDEN) continue;
			if (seen === limit) return { files, folders, more: true };
			seen++;
			const path = next === "" ? entry.name : `${next}/${entry.name}`;
			if (entry.isDirectory()) {
				folders.push(path);
				queue.push(path);
			} else if (entry.isFile()) {
				files.push(path);
			}
		}
	}
	return { files, folders, more: false };
}

export function createRunFolders(dataDir: string) {
	const root = join(dataDir, "run-folders");

	function path(runId: string): string {
		if (!RUN_ID.test(runId)) {
			throw new Refusal("invalid", "That is not the id of a run.");
		}
		return join(root, runId);
	}

	async function folderOf(runId: string): Promise<string | null> {
		const folder = path(runId);
		const info = await lstat(folder).catch(() => null);
		return info?.isDirectory() ? folder : null;
	}

	return {
		path,
		async make(runId: string): Promise<{ path: string; made: boolean }> {
			const folder = path(runId);
			const before = await stat(folder).catch(() => null);
			if (before?.isDirectory()) return { path: folder, made: false };
			await mkdir(folder, { recursive: true });
			return { path: folder, made: true };
		},
		async remove(runId: string): Promise<void> {
			await rm(path(runId), { recursive: true, force: true });
		},

		async runIds(): Promise<string[]> {
			return (await entriesOf(root)).flatMap((entry) =>
				entry.isDirectory() && RUN_ID.test(entry.name) ? [entry.name] : [],
			);
		},

		async list(runId: string): Promise<RunFolderList | null> {
			const folder = await folderOf(runId);
			if (!folder) return null;
			const walked = await walk(folder, RUN_FILES_MAX);
			const files = await Promise.all(
				walked.files.map(async (file): Promise<RunFile | null> => {
					const info = await lstat(join(folder, file)).catch(() => null);
					return info?.isFile()
						? { path: file, size: info.size, modifiedAt: info.mtimeMs }
						: null;
				}),
			);
			return {
				files: files
					.filter((file): file is RunFile => file !== null)
					.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
				more: walked.more,
			};
		},

		async file(
			runId: string,
			relative: string,
		): Promise<{ file: RunFile; path: string } | null> {
			const parts = folderPathParts(relative);
			if (parts === null) throw new Refusal("invalid", NOT_A_RUN_FILE);
			const folder = await folderOf(runId);
			if (!folder) return null;
			const entry = await entryUnder(folder, parts);
			if (entry.kind !== "file") return null;
			return {
				file: {
					path: parts.join("/"),
					size: entry.size,
					modifiedAt: entry.modifiedAt,
				},
				path: entry.path,
			};
		},

		async lastChange(runId: string): Promise<number | null> {
			const folder = await folderOf(runId);
			if (!folder) return null;
			const walked = await walk(folder, RUN_FILES_MAX);
			const times = await Promise.all(
				["", ...walked.folders, ...walked.files].map(
					async (entry) =>
						(await lstat(join(folder, entry)).catch(() => null))?.mtimeMs ?? 0,
				),
			);
			return Math.max(...times);
		},
	};
}
