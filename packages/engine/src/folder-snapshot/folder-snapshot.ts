import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import { sha256OfFile } from "../archive";

export type FolderFile = {
	path: string;
	size: number;
	changedAt: number;
};

export type FolderPaths = {
	counts(path: string): boolean;
	readable(path: string): boolean;
};

export type FileStamp = { size: number; mtimeMs: number };

type FolderChanges<Stamp> = {
	changed: ReadonlyMap<string, FolderFile>;
	gone: Stamp[];
};

export type FolderSnapshot = {
	dir: string;
	files: readonly FolderFile[];
	readable: readonly FolderFile[];
	newestReadable: number;
	file(path: string): FolderFile | undefined;
	changedSince<Stamp extends FileStamp>(
		base: ReadonlyMap<string, Stamp>,
		among?: readonly FolderFile[],
	): FolderChanges<Stamp>;
	sha256(path: string): Promise<string | null>;
};

const MAX_READABLE = 20_000;

export async function snapshotFolder(
	dir: string,
	paths: FolderPaths,
): Promise<FolderSnapshot> {
	const files: FolderFile[] = [];
	const readable: FolderFile[] = [];
	let newestReadable = 0;
	const visit = async (abs: string, rel: string): Promise<void> => {
		const names = await readdir(abs).catch(() => null);
		if (!names) return;
		names.sort();
		const infos = await Promise.all(
			names.map((name) => lstat(join(abs, name)).catch(() => null)),
		);
		for (const [i, info] of infos.entries()) {
			if (!info) continue;
			const name = names[i] as string;
			const path = rel === "" ? name : `${rel}/${name}`;
			if (info.isDirectory()) {
				if (!paths.counts(`${path}/x`)) continue;
				if (paths.readable(`${path}/x`) && readable.length < MAX_READABLE) {
					newestReadable = Math.max(newestReadable, info.mtimeMs);
				}
				await visit(join(abs, name), path);
			} else if (info.isFile() && paths.counts(path)) {
				const file = { path, size: info.size, changedAt: info.mtimeMs };
				files.push(file);
				if (paths.readable(path) && readable.length < MAX_READABLE) {
					readable.push(file);
					newestReadable = Math.max(newestReadable, info.mtimeMs);
				}
			}
		}
	};
	await visit(dir, "");

	const byPath = new Map(files.map((file) => [file.path, file]));
	const hashes = new Map<string, Promise<string | null>>();
	return {
		dir,
		files,
		readable,
		newestReadable,
		file: (path) => byPath.get(path),
		changedSince<Stamp extends FileStamp>(
			base: ReadonlyMap<string, Stamp>,
			among: readonly FolderFile[] = files,
		) {
			const changed = new Map<string, FolderFile>();
			const seen = new Set<string>();
			for (const file of among) {
				seen.add(file.path);
				const known = base.get(file.path);
				if (
					!known ||
					known.size !== file.size ||
					known.mtimeMs !== file.changedAt
				) {
					changed.set(file.path, file);
				}
			}
			const gone = [...base].flatMap(([path, known]) =>
				seen.has(path) ? [] : [known],
			);
			return { changed, gone };
		},
		sha256(path) {
			let hash = hashes.get(path);
			if (!hash) {
				hash = sha256OfFile(join(dir, ...path.split("/"))).catch(() => null);
				hashes.set(path, hash);
			}
			return hash;
		},
	};
}
