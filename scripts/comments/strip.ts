import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { commentsOf, filledBy, sourceFiles, stays } from "./scan";

export function strip(source: string, file: string): string {
	const comments = commentsOf(source, file).filter(
		(comment) => !stays(comment.text),
	);
	let out = source;
	for (const comment of comments.reverse()) {
		const tag = filledBy(comment.text);
		if (tag !== undefined) {
			out = `${out.slice(0, comment.pos)}/** @filledBy ${tag} */${out.slice(comment.end)}`;
			continue;
		}
		let from = comment.holder?.pos ?? comment.pos;
		let to = comment.holder?.end ?? comment.end;
		const lineStart = out.lastIndexOf("\n", from - 1) + 1;
		const newline = out.indexOf("\n", to);
		const lineEnd = newline === -1 ? out.length : newline;
		const before = out.slice(lineStart, from);
		const after = out.slice(to, lineEnd);
		if (before.trim() === "" && after.trim() === "") {
			from = lineStart;
			to = newline === -1 ? out.length : newline + 1;
		} else if (after.trim() === "") {
			from = lineStart + before.trimEnd().length;
			to = lineEnd;
		} else if (before.trim() !== "" && /\s$/.test(before)) {
			to += after.length - after.trimStart().length;
		}
		out = out.slice(0, from) + out.slice(to);
	}
	return out;
}

if (import.meta.main) {
	const root = join(import.meta.dir, "..", "..");
	const under = process.argv.slice(2);
	let files = 0;
	let lines = 0;
	for (const file of sourceFiles(root, under.length > 0 ? under : ["."])) {
		const full = join(root, file);
		const source = readFileSync(full, "utf8");
		const next = strip(source, file);
		if (next === source) continue;
		writeFileSync(full, next);
		files++;
		lines += source.split("\n").length - next.split("\n").length;
	}
	console.log(`Removed the comments of ${files} files: ${lines} lines.`);
}
