import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { debtOf } from "../check-time";

export const NESTING_DEBT = "scripts/nesting-debt.txt";
export const KIND_FOLDER_DEBT = "scripts/kind-folder-debt.txt";

export type Finding = { line: string; message: string };

export function debtList(root: string, file: string): string[] {
	const path = join(root, file);
	return existsSync(path) ? debtOf(readFileSync(path, "utf8")) : [];
}

export const linesOf = (lines: string[], workspace: string): string[] =>
	lines.filter((line) => line.startsWith(`${workspace}/`));

export function ratchet(
	file: string,
	listed: string[],
	found: Finding[],
): string[] {
	const debt = new Set(listed);
	const lines = new Set(found.map((finding) => finding.line));
	const problems = found
		.filter((finding) => !debt.has(finding.line))
		.map((finding) => finding.message);
	for (const line of [...debt].sort()) {
		if (!lines.has(line))
			problems.push(`${file}: "${line}" is clean now. Remove the line.`);
	}
	return problems;
}
