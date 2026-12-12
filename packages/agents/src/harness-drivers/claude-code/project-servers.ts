import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord } from "@nightshift/flows";

export const PROJECT_FILE_LIMIT_BYTES = 1_048_576;
const READ_LIMIT_MS = 2_000;

type Place = "copy" | "person";

type FileRead = { text: string } | { refused: string } | { missing: true };

function errorCode(error: unknown): string {
	return isRecord(error) && typeof error.code === "string" ? error.code : "";
}

async function readGuarded(path: string, place: Place): Promise<FileRead> {
	const flags =
		constants.O_RDONLY |
		constants.O_NONBLOCK |
		(place === "copy" ? constants.O_NOFOLLOW : 0);
	let handle: Awaited<ReturnType<typeof open>>;
	try {
		handle = await open(path, flags);
	} catch (error) {
		const code = errorCode(error);
		if (code === "ENOENT" || code === "ENOTDIR") return { missing: true };
		return {
			refused:
				code === "ELOOP" || code === "EMLINK"
					? "it is a link"
					: "it cannot be opened",
		};
	}
	try {
		const stats = await handle.stat();
		if (!stats.isFile()) return { refused: "it is not a regular file" };
		if (stats.size > PROJECT_FILE_LIMIT_BYTES) {
			return { refused: "it is larger than 1 MB" };
		}
		const buffer = Buffer.alloc(stats.size);
		const { bytesRead } = await handle.read(buffer, 0, stats.size, 0);
		return { text: buffer.subarray(0, bytesRead).toString("utf8") };
	} catch {
		return { refused: "it cannot be read" };
	} finally {
		await handle.close().catch(() => {});
	}
}

async function inTime(read: Promise<FileRead>): Promise<FileRead> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<FileRead>((resolve) => {
		timer = setTimeout(
			() => resolve({ refused: "the read took too long" }),
			READ_LIMIT_MS,
		);
	});
	try {
		return await Promise.race([read, late]);
	} finally {
		clearTimeout(timer);
	}
}

async function plainFolder(path: string): Promise<boolean> {
	try {
		return (await lstat(path)).isDirectory();
	} catch {
		return false;
	}
}

type Note = (line: string) => void;

async function jsonOf(
	path: string,
	place: Place,
	note: Note,
): Promise<unknown> {
	const read = await inTime(readGuarded(path, place));
	if ("missing" in read) return undefined;
	if ("refused" in read) {
		note(`[agents] Night Shift did not read ${path}: ${read.refused}.`);
		return undefined;
	}
	try {
		return JSON.parse(read.text);
	} catch {
		return undefined;
	}
}

async function turnedOff(
	cwd: string,
	configDir: string,
	note: Note,
): Promise<Set<string>> {
	const ofCopy = (await plainFolder(join(cwd, ".claude")))
		? ["settings.json", "settings.local.json"].map((name) =>
				jsonOf(join(cwd, ".claude", name), "copy", note),
			)
		: [];
	const settings = await Promise.all([
		jsonOf(join(configDir, "settings.json"), "person", note),
		...ofCopy,
	]);
	const off = new Set<string>();
	for (const file of settings) {
		const names = isRecord(file) ? file.disabledMcpjsonServers : undefined;
		if (!Array.isArray(names)) continue;
		for (const name of names) if (typeof name === "string") off.add(name);
	}
	return off;
}

export function claudeConfigDir(
	env: Readonly<Record<string, string | undefined>> = process.env,
): string {
	return env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
}

export async function projectMcpServers(
	cwd: string,
	configDir: string = claudeConfigDir(),
	note: Note = (line) => console.warn(line),
): Promise<Record<string, unknown>> {
	const file = await jsonOf(join(cwd, ".mcp.json"), "copy", note);
	const servers =
		isRecord(file) && isRecord(file.mcpServers) ? file.mcpServers : {};
	if (Object.keys(servers).length === 0) return {};
	const off = await turnedOff(cwd, configDir, note);
	return Object.fromEntries(
		Object.entries(servers).filter(
			([name, server]) => isRecord(server) && !off.has(name),
		),
	);
}
