import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { SpaceArchive } from "../../../../archive";
import { artifactsRoot } from "../../../../artifacts";
import { runFileRoots } from "../../../../log";
import type { RunHistoryFiles } from "../../application/ports";

const RUN_ID = /^[\w-]{1,128}$/;

async function bytesIn(dir: string): Promise<number | null> {
	const entries = await readdir(dir, {
		recursive: true,
		withFileTypes: true,
	}).catch(() => null);
	if (entries === null) return null;
	let bytes = 0;
	for (const entry of entries) {
		if (!entry.isFile()) continue;
		bytes +=
			(await stat(join(entry.parentPath, entry.name)).catch(() => null))
				?.size ?? 0;
	}
	return bytes;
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

export function nodeRunHistoryFiles(deps: {
	dataDir: string;
	archive: Pick<SpaceArchive["here"], "runs" | "dropRun">;
}): RunHistoryFiles {
	const artifacts = artifactsRoot(deps.dataDir);
	const roots = [...runFileRoots(deps.dataDir), artifacts];
	return {
		async kept() {
			const runs = new Map<string, number>();
			const note = (runId: string, changedAt: number) =>
				runs.set(runId, Math.max(changedAt, runs.get(runId) ?? 0));
			for (const root of roots) {
				for (const runId of await readdir(root).catch(() => [] as string[])) {
					if (!RUN_ID.test(runId)) continue;
					const changedAt = await lastChangeIn(join(root, runId));
					if (changedAt !== null) note(runId, changedAt);
				}
			}
			for (const run of await deps.archive.runs()) {
				note(run.runId, run.changedAt);
			}
			return [...runs].map(([runId, changedAt]) => ({ runId, changedAt }));
		},
		async remove(runId) {
			if (!RUN_ID.test(runId)) throw new Error(`"${runId}" is not an id.`);
			const artifactBytes = await bytesIn(join(artifacts, runId));
			for (const root of roots) {
				await rm(join(root, runId), { recursive: true, force: true });
			}
			await deps.archive.dropRun(runId);
			return { artifactBytes };
		},
	};
}
