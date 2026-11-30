import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { findProgram } from "../port";

const TIMEOUT_MS = 15_000;

export type ProbeOutput = { code: number; stdout: string; stderr: string };

export async function probe(
	argv: string[],
	env: Record<string, string> = {},
): Promise<ProbeOutput> {
	const child = Bun.spawn(argv, {
		cwd: homedir(),
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		env: { ...process.env, NO_COLOR: "1", ...env },
	});
	const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
	try {
		const [stdout, stderr, code] = await Promise.all([
			new Response(child.stdout).text(),
			new Response(child.stderr).text(),
			child.exited,
		]);
		return { code, stdout, stderr };
	} finally {
		clearTimeout(timer);
	}
}

export async function resolveBin(bin: string): Promise<string | null> {
	if (bin.includes("/")) {
		const path = bin.startsWith("~/") ? homedir() + bin.slice(1) : bin;
		try {
			return (await stat(path)).isFile() ? path : null;
		} catch {
			return null;
		}
	}
	return findProgram(bin);
}

export function firstLine(text: string): string | null {
	return (
		text
			.split("\n")
			.map((l) => l.trim())
			.find(Boolean) ?? null
	);
}
