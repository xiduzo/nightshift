import { randomUUID } from "node:crypto";
import {
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Git } from "./git";

type SessionFile = { start: string; glob: string; shape: string; end: string };

const RUN_ID = { glob: "[0-9]*-*", shape: "\\d{10,}-[a-z0-9]*" };

const SESSION_FILES: readonly SessionFile[] = [
	{ start: ".tanstack-mcp-bridge-claude-code-", ...RUN_ID, end: ".json" },
	{ start: "tanstack-claude-run-claude-code-", ...RUN_ID, end: ".mjs" },
	{ start: "tanstack-claude-argv-claude-code-", ...RUN_ID, end: ".json" },
	{ start: "tanstack-output-schema-claude-code-", ...RUN_ID, end: ".json" },
	{ start: ".tanstack-output-schema-codex-", ...RUN_ID, end: ".json" },
	{
		start: ".tanstack-projected-",
		glob: "[0-9a-f]*",
		shape: "[0-9a-f]{16}",
		end: "",
	},
];

const EXCLUDE_LINES = SESSION_FILES.map(
	({ start, glob, end }) => `/${start}${glob}${end}`,
);

const plain = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const NAMES = SESSION_FILES.map(
	({ start, shape, end }) =>
		new RegExp(`^${plain(start)}${shape}${plain(end)}$`),
);

function isSessionFile(name: string): boolean {
	return NAMES.some((shape) => shape.test(name));
}

async function addMissingLines(file: string): Promise<void> {
	const text = await readFile(file, "utf8").catch(() => "");
	const lines = new Set(text.split("\n").map((line) => line.trim()));
	const missing = EXCLUDE_LINES.filter((line) => !lines.has(line));
	if (missing.length === 0) return;
	await mkdir(dirname(file), { recursive: true });
	const gap = text === "" || text.endsWith("\n") ? "" : "\n";
	const draft = `${file}.${randomUUID()}`;
	try {
		await writeFile(draft, `${text}${gap}${missing.join("\n")}\n`);
		await rename(draft, file);
	} finally {
		await rm(draft, { force: true });
	}
}

export async function hideSessionFiles(git: Git, cwd: string): Promise<void> {
	try {
		const args = ["rev-parse", "--git-path", "info/exclude"];
		const found = await git.run(cwd, args);
		if (found.exitCode !== 0 || !found.stdout) return;
		await addMissingLines(resolve(cwd, found.stdout));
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
