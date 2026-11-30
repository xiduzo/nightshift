import { readFileSync } from "node:fs";
import { join } from "node:path";

import { banned, sourceFiles } from "./scan";

const CONTEXT_LINES = 3;

export function digest(source: string, file: string): string {
	const comments = banned(source, file);
	if (comments.length === 0) return "";
	const lines = source.split("\n");
	const out = [`## ${file}`];
	for (const comment of comments) {
		const span =
			comment.line === comment.endLine
				? `L${comment.line}`
				: `L${comment.line}-${comment.endLine}`;
		out.push(`[${span}] ${comment.text}`);
		if (!comment.wholeLines) {
			out.push(`> ${(lines[comment.line - 1] ?? "").trim()}`);
			continue;
		}
		const code = lines
			.slice(comment.endLine, comment.endLine + CONTEXT_LINES)
			.map((line) => line.trim())
			.filter((line) => line !== "" && !/^(\/\/|\/\*|\*)/.test(line));
		for (const line of code) out.push(`> ${line.slice(0, 160)}`);
	}
	return `${out.join("\n")}\n`;
}

if (import.meta.main) {
	const root = join(import.meta.dir, "..", "..");
	const under = process.argv.slice(2);
	for (const file of sourceFiles(root, under.length > 0 ? under : ["."])) {
		const text = digest(readFileSync(join(root, file), "utf8"), file);
		if (text !== "") console.log(text);
	}
}
