import { type FSWatcher, lstatSync, watch as watchFolder } from "node:fs";
import { lstat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FolderChanges } from "../../application/ports";

const COOKIE = ".nightshift-cookie-";
const COOKIE_WAIT_MS = 2_000;

type Watch = {
	dir: string;
	ino: number;
	watcher: FSWatcher | null;
	changed: boolean;
	live: boolean;
	cookies: Map<string, () => void>;
};

export function fsFolderChanges(
	folderOf: (projectId: string) => string,
): FolderChanges & { close(): void } {
	const watches = new Map<string, Watch>();
	let cookies = 0;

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

	function start(projectId: string): void {
		if (live(projectId)) return;
		const dir = folderOf(projectId);
		const info = lstatSync(dir, { throwIfNoEntry: false });
		if (!info?.isDirectory()) return;
		const watch: Watch = {
			dir,
			ino: info.ino,
			watcher: null,
			changed: false,
			live: true,
			cookies: new Map(),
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
					} else if (!path.startsWith(COOKIE)) {
						watch.changed = true;
					}
				},
			);
			watch.watcher.on("error", () => end(projectId, watch));
		} catch {
			return;
		}
		watches.set(projectId, watch);
	}

	async function settled(watch: Watch): Promise<boolean> {
		const info = await lstat(watch.dir).catch(() => null);
		if (!info?.isDirectory() || info.ino !== watch.ino) return false;
		cookies += 1;
		const name = `${COOKIE}${process.pid}-${cookies}`;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const seen = new Promise<boolean>((resolve) => {
			watch.cookies.set(name, () => resolve(watch.live));
			timer = setTimeout(() => resolve(false), COOKIE_WAIT_MS);
		});
		try {
			const file = join(watch.dir, name);
			await writeFile(file, "");
			await unlink(file);
			return await seen;
		} catch {
			return false;
		} finally {
			clearTimeout(timer);
			watch.cookies.delete(name);
		}
	}

	return {
		watch: start,
		mark(projectId) {
			const watch = live(projectId);
			if (!watch) return false;
			watch.changed = false;
			return true;
		},
		async unchanged(projectId) {
			const watch = live(projectId);
			if (!watch) return false;
			if (!(await settled(watch))) {
				end(projectId, watch);
				return false;
			}
			return watch.live && !watch.changed;
		},
		stop(projectId) {
			const watch = watches.get(projectId);
			if (watch) end(projectId, watch);
		},
		close() {
			for (const [projectId, watch] of watches) end(projectId, watch);
		},
	};
}
