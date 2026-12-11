import { appendFile, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Git } from "./git";

const SESSION_FILE_NAMES = [
	".tanstack-mcp-bridge-*.json",
	"tanstack-claude-run-*.mjs",
	"tanstack-claude-argv-*.json",
	"tanstack-output-schema-*.json",
	".tanstack-output-schema-*.json",
	".tanstack-projected-*",
] as const;

const EXCLUDE_LINES = SESSION_FILE_NAMES.map((name) => `/${name}`);

function isSessionFile(name: string): boolean {
	return SESSION_FILE_NAMES.some((pattern) => {
		const [start = "", end = ""] = pattern.split("*");
		return (
			name.length >= start.length + end.length &&
			name.startsWith(start) &&
			name.endsWith(end)
		);
	});
}

async function addMissingLines(file: string): Promise<void> {
	const text = await readFile(file, "utf8").catch(() => "");
	const lines = new Set(text.split("\n").map((line) => line.trim()));
	const missing = EXCLUDE_LINES.filter((line) => !lines.has(line));
	if (missing.length === 0) return;
	await mkdir(dirname(file), { recursive: true });
	const gap = text === "" || text.endsWith("\n") ? "" : "\n";
	await appendFile(file, `${gap}${missing.join("\n")}\n`);
}

const writing = new Map<string, Promise<void>>();

export async function hideSessionFiles(git: Git, cwd: string): Promise<void> {
	try {
		const args = ["rev-parse", "--git-path", "info/exclude"];
		const found = await git.run(cwd, args);
		if (found.exitCode !== 0 || !found.stdout) return;
		const file = resolve(cwd, found.stdout);
		const written = (writing.get(file) ?? Promise.resolve())
			.catch(() => {})
			.then(() => addMissingLines(file))
			.finally(() => {
				if (writing.get(file) === written) writing.delete(file);
			});
		writing.set(file, written);
		await written;
	} catch (error) {
		console.warn(
			`[projects] the files of an agent's session are not hidden from git in ${cwd}: ${error}`,
		);
	}
}

export async function removeStaleSessionFiles(
	git: Git,
	cwd: string,
): Promise<void> {
	try {
		const names = (await readdir(cwd).catch(() => [])).filter(isSessionFile);
		if (names.length === 0) return;
		const tracked = await git.run(cwd, [
			"--literal-pathspecs",
			"ls-files",
			"-z",
			"--",
			...names,
		]);
		if (tracked.exitCode !== 0) return;
		const kept = new Set(tracked.stdout.split("\0").filter(Boolean));
		await Promise.all(
			names
				.filter((name) => !kept.has(name))
				.map((name) => rm(join(cwd, name)).catch(() => {})),
		);
	} catch (error) {
		console.warn(
			`[projects] the files that an agent's session left in ${cwd} are not removed: ${error}`,
		);
	}
}
