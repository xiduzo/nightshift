import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { banned, sourceFiles } from "./comments/scan";

const DEBT = "scripts/comment-debt.txt";

export function debtOf(text: string): Map<string, number> {
	const debt = new Map<string, number>();
	for (const raw of text.split("\n")) {
		const line = raw.replace(/#.*/, "").trim();
		if (line === "") continue;
		const [file, count] = line.split(/\s+/);
		if (file) debt.set(file, Number(count));
	}
	return debt;
}

export function countsOf(root: string): Map<string, number> {
	const counts = new Map<string, number>();
	for (const file of sourceFiles(root)) {
		const found = banned(readFileSync(join(root, file), "utf8"), file);
		if (found.length > 0) counts.set(file, found.length);
	}
	return counts;
}

export function checkComments(root: string, debtText: string): string[] {
	const debt = debtOf(debtText);
	const problems: string[] = [];
	for (const file of sourceFiles(root)) {
		const found = banned(readFileSync(join(root, file), "utf8"), file);
		const allowed = debt.get(file);
		if (allowed === undefined) {
			for (const comment of found)
				problems.push(
					`${file}:${comment.line} has a comment. Say it with a name, a test or an ADR.`,
				);
		} else if (found.length > allowed) {
			problems.push(
				`${file} has ${found.length} comments and ${DEBT} allows ${allowed}. Remove the new ones.`,
			);
		} else if (found.length === 0) {
			problems.push(`${DEBT}: ${file} has no comments. Remove it.`);
		} else if (found.length < allowed) {
			problems.push(
				`${DEBT}: ${file} has ${found.length} comments, not ${allowed}. Lower the number.`,
			);
		}
	}
	for (const [file, allowed] of debt) {
		if (!Number.isInteger(allowed) || allowed < 1)
			problems.push(`${DEBT}: ${file} needs a count of 1 or more.`);
		if (!existsSync(join(root, file)))
			problems.push(`${DEBT}: ${file} is not a file. Remove it.`);
	}
	return problems;
}

export function lowered(root: string, debtText: string): string {
	const debt = debtOf(debtText);
	const counts = countsOf(root);
	const head = debtText.split("\n").filter((line) => line.startsWith("#"));
	const lines = [...debt.keys()]
		.sort()
		.map((file) => [file, Math.min(debt.get(file) ?? 0, counts.get(file) ?? 0)])
		.filter(([, count]) => Number(count) > 0)
		.map(([file, count]) => `${file} ${count}`);
	return `${[...head, ...lines].join("\n")}\n`;
}

if (import.meta.main) {
	const root = join(import.meta.dir, "..");
	const path = join(root, DEBT);
	if (process.argv.includes("--update"))
		writeFileSync(path, lowered(root, readFileSync(path, "utf8")));
	const problems = checkComments(root, readFileSync(path, "utf8"));
	if (problems.length > 0) {
		console.error('Comment check failed (AGENTS.md, "No comments"):\n');
		for (const problem of problems.slice(0, 200)) console.error(`- ${problem}`);
		if (problems.length > 200)
			console.error(`\n${problems.length - 200} more.`);
		console.error(
			"\nAfter you remove comments from a listed file, run: bun scripts/check-comments.ts --update",
		);
		process.exit(1);
	}
	console.log("Comment check passed.");
}
