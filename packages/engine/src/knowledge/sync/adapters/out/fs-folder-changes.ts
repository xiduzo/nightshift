import { type FSWatcher, lstatSync, watch as watchFolder } from "node:fs";
import { lstat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { KNOWLEDGE_INDEX_FILE } from "@nightshift/flows";
import type { FolderChanges } from "../../application/ports";

const COOKIE = ".nightshift-cookie-";
const COOKIE_WAIT_MS = 2_000;
const COOKIE_AGAIN_MS = 100;

type Watch = {
	dir: string;
	ino: number;
	watcher: FSWatcher | null;
	live: boolean;
	ready: boolean;
	cookies: Map<string, () => void>;
	changed: Map<number, boolean>;
};

export type SharedFolderChanges = {
	reader(): FolderChanges;
	close(): void;
};

function outsideTheFiles(path: string): boolean {
	const top = path.split(/[\\/]/)[0] ?? "";
	return (
		top.startsWith(".") ||
		top.toLowerCase() === KNOWLEDGE_INDEX_FILE.toLowerCase()
	);
}

export function fsFolderChanges(
	folderOf: (projectId: string) => string,
	cookieWaitMs = COOKIE_WAIT_MS,
): SharedFolderChanges {
	const watches = new Map<string, Watch>();
	let cookies = 0;
	let readers = 0;

	function end(projectId: string, watch: Watch): void {
		watch.live = false;
		watch.watcher?.close();
		for (const wake of watch.cookies.values()) wake();
		watch.cookies.clear();
		if (watches.get(projectId) === watch) watches.delete(projectId);
	}

	function live(projectId: string): Watch | null {
		const watch = watches.get(projectId);
		return watch?.live ? watch : null;
	}

	function start(projectId: string): Watch | null {
		const running = live(projectId);
		if (running) return running;
		const dir = folderOf(projectId);
		const info = lstatSync(dir, { throwIfNoEntry: false });
		if (!info?.isDirectory()) return null;
		const watch: Watch = {
			dir,
			ino: info.ino,
			watcher: null,
			live: true,
			ready: false,
			cookies: new Map(),
			changed: new Map(),
		};
		try {
			watch.watcher = watchFolder(
				dir,
				{ recursive: true, persistent: false },
				(_event, name) => {
					if (name === null || name === undefined) {
						end(projectId, watch);
						return;
					}
					const path = String(name);
					const wake = watch.cookies.get(path);
					if (wake) {
						watch.cookies.delete(path);
						wake();
					} else if (!outsideTheFiles(path)) {
						for (const reader of watch.changed.keys()) {
							watch.changed.set(reader, true);
						}
					}
				},
			);
			watch.watcher.on("error", () => end(projectId, watch));
		} catch {
			return null;
		}
		watches.set(projectId, watch);
		settled(watch).then((seen) => {
			if (!seen) end(projectId, watch);
		});
		return watch;
	}

	async function settled(watch: Watch): Promise<boolean> {
		const info = await lstat(watch.dir).catch(() => null);
		if (!info?.isDirectory() || info.ino !== watch.ino) return false;
		cookies += 1;
		const name = `${COOKIE}${process.pid}-${cookies}`;
		const file = join(watch.dir, name);
		let answered = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const seen = new Promise<boolean>((resolve) => {
			watch.cookies.set(name, () => resolve(watch.live));
			timer = setTimeout(() => resolve(false), cookieWaitMs);
		}).finally(() => {
			answered = true;
		});
		const drop = async (): Promise<boolean> => {
			try {
				await writeFile(file, "");
				await unlink(file);
				return true;
			} catch {
				return false;
			}
		};
		try {
			if (!(await drop())) return false;
			while (!answered) {
				await Promise.race([seen, Bun.sleep(COOKIE_AGAIN_MS)]);
				if (!answered && !(await drop())) return false;
			}
			const live = await seen;
			if (live) watch.ready = true;
			return live;
		} finally {
			clearTimeout(timer);
			watch.cookies.delete(name);
		}
	}

	function reader(): FolderChanges {
		readers += 1;
		const id = readers;
		const watched = (projectId: string) => {
			const watch = live(projectId);
			return watch?.changed.has(id) ? watch : null;
		};
		return {
			watch(projectId) {
				const watch = start(projectId);
				if (watch && !watch.changed.has(id)) watch.changed.set(id, false);
			},
			mark(projectId) {
				const watch = watched(projectId);
				if (!watch?.ready) return false;
				watch.changed.set(id, false);
				return true;
			},
			async unchanged(projectId) {
				const watch = watched(projectId);
				if (!watch) return false;
				if (!(await settled(watch))) {
					end(projectId, watch);
					return false;
				}
				return watch.live && watch.changed.get(id) === false;
			},
			stop(projectId) {
				const watch = watches.get(projectId);
				if (!watch) return;
				watch.changed.delete(id);
				if (watch.changed.size === 0) end(projectId, watch);
			},
		};
	}

	return {
		reader,
		close() {
			for (const [projectId, watch] of watches) end(projectId, watch);
		},
	};
}
