import { access, constants, readdir, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { now } from "@nightshift/time";
import { type CliCheck, firstLine, probe } from "../doctor";

export type CliToolCheck = CliCheck & {
	help: string | null;
};

export async function checkCli(
	name: string,
	searchPath: string = process.env.PATH ?? "",
): Promise<CliToolCheck> {
	const check = await programCheck(name, searchPath);
	return { ...check, help: check.path ? await cliHelpAt(check.path) : null };
}

async function programCheck(
	name: string,
	searchPath: string,
): Promise<CliCheck> {
	const path = Bun.which(name, { PATH: searchPath });
	const check: CliCheck = {
		bin: name,
		path,
		version: null,
		account: null,
		signIn: "unknown",
		facts: [],
		problem: path
			? null
			: `Night Shift cannot find ${name} on this computer. Install it, then check again.`,
		checkedAt: now(),
	};
	if (!path) return check;
	try {
		const out = await probe([path, "--version"]);
		return out.code === 0
			? { ...check, version: firstLine(out.stdout) }
			: check;
	} catch {
		return check;
	}
}

export const HELP_MAX_CHARS = 8_000;

const HELP_ENV: Record<string, string> = {
	PAGER: "cat",
	MANPAGER: "cat",
	GIT_PAGER: "cat",
	TERM: "dumb",
	CLICOLOR: "0",
	COLUMNS: "100",
};

export function plainHelp(text: string): string {
	return (
		text
			// biome-ignore lint/suspicious/noControlCharactersInRegex: terminal escapes.
			.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: overstrike (`X\bX`, `_\bX`).
			.replace(/[^\n]\x08/g, "")
			.replace(/\r\n?/g, "\n")
			.replace(/[ \t]+$/gm, "")
			.replace(/\n{3,}/g, "\n\n")
			.trim()
	);
}

function capHelp(text: string): string {
	if (text.length <= HELP_MAX_CHARS) return text;
	const cut = text.slice(0, HELP_MAX_CHARS);
	const lastLine = cut.lastIndexOf("\n");
	return `${lastLine > 0 ? cut.slice(0, lastLine) : cut}\n…`;
}

export async function cliHelpAt(path: string): Promise<string | null> {
	for (const flag of ["--help", "-h"]) {
		try {
			const out = await probe([path, flag], HELP_ENV);
			const text = plainHelp(out.stdout.trim() ? out.stdout : out.stderr);
			if (text && (out.code === 0 || /usage/i.test(text))) {
				return capHelp(text);
			}
		} catch {}
	}
	return null;
}

const helpCache = new Map<string, { stamp: string; help: string }>();

export async function cliHelp(
	name: string,
	searchPath: string = process.env.PATH ?? "",
): Promise<string | null> {
	const path = Bun.which(name, { PATH: searchPath });
	if (!path) return null;
	let stamp: string;
	try {
		const info = await stat(path);
		stamp = `${info.mtimeMs}:${info.size}`;
	} catch {
		return null;
	}
	const cached = helpCache.get(path);
	if (cached?.stamp === stamp) return cached.help;
	const help = await cliHelpAt(path);
	if (help) helpCache.set(path, { stamp, help });
	return help;
}

export async function pathPrograms(
	path: string = process.env.PATH ?? "",
): Promise<string[]> {
	const names = new Set<string>();
	for (const dir of new Set(path.split(delimiter).filter(Boolean))) {
		let entries: string[];
		try {
			entries = await readdir(dir);
		} catch {
			continue;
		}
		await Promise.all(
			entries.map(async (entry) => {
				if (names.has(entry) || entry.startsWith(".")) return;
				try {
					const file = join(dir, entry);
					if (!(await stat(file)).isFile()) return;
					await access(file, constants.X_OK);
					names.add(entry);
				} catch {}
			}),
		);
	}
	return [...names].sort((a, b) => a.localeCompare(b));
}
