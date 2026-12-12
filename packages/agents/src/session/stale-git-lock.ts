import { readFileSync } from "node:fs";
import { readFile, rm, stat } from "node:fs/promises";
import { uptime } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { now } from "@nightshift/time";

const TICKS_PER_SECOND = 100;
const MARGIN_MS = 10_000;
const GIT_DIR = /^gitdir: (.+)$/m;

function firstProcessStartedAt(): number {
	try {
		const first = readFileSync("/proc/1/stat", "utf8");
		const ticks = Number(
			first.slice(first.lastIndexOf(")") + 2).split(" ")[19],
		);
		const up = Number(readFileSync("/proc/uptime", "utf8").split(" ")[0]);
		if (Number.isFinite(ticks) && Number.isFinite(up)) {
			return now() - (up - ticks / TICKS_PER_SECOND) * 1_000;
		}
	} catch {}
	return now() - uptime() * 1_000;
}

async function gitDirOf(folder: string): Promise<string | undefined> {
	const entry = join(folder, ".git");
	try {
		if ((await stat(entry)).isDirectory()) return entry;
		const linked = GIT_DIR.exec(await readFile(entry, "utf8"))?.[1]?.trim();
		if (!linked) return undefined;
		return isAbsolute(linked) ? linked : resolve(folder, linked);
	} catch {
		return undefined;
	}
}

export async function removeGitLockOfAnEarlierBoot(
	folder: string,
): Promise<void> {
	const gitDir = await gitDirOf(folder);
	if (!gitDir) return;
	const lock = join(gitDir, "index.lock");
	try {
		const { mtimeMs } = await stat(lock);
		if (mtimeMs >= firstProcessStartedAt() - MARGIN_MS) return;
		await rm(lock, { force: true });
		console.warn(
			`[agents] removed ${lock}: it is older than every process that runs now, so no git command holds it.`,
		);
	} catch {}
}
