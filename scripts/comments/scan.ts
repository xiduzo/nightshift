import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "@typescript/typescript6";

export type Comment = {
	pos: number;
	end: number;
	line: number;
	endLine: number;
	text: string;
	wholeLines: boolean;
	holder?: { pos: number; end: number };
};

const DIRECTIVE =
	/^(\/\/\/\s*<(reference|amd-)|\/[/*]+\s*(@ts-(expect-error|ignore|nocheck|check)|biome-ignore|[@#]__PURE__|@vite-ignore|@jsx|@vitest-environment|v8 ignore|c8 ignore|webpack[A-Z]))/;

const FILLED_BY = /@filledBy[ \t]+([^\s:;,.*]+)/;

export const isDirective = (text: string) => DIRECTIVE.test(text);

export const filledBy = (text: string) => FILLED_BY.exec(text)?.[1];

export const isBareTag = (text: string) => {
	const name = filledBy(text);
	return name !== undefined && text === `/** @filledBy ${name} */`;
};

export const stays = (text: string) => isDirective(text) || isBareTag(text);

const SKIP_DIR = new Set(["node_modules", "dist", "build", "ios", "android"]);

const GENERATED = [
	/^packages\/ui\/src\/components\//,
	/^packages\/ui-native\/src\/components\/ui\//,
	/^packages\/semconv\/src\/registry\/generated\.ts$/,
	/\.gen\.ts$/,
	/^(apps|packages)\/[^/]+\/src\/env\.ts$/,
	/\.d\.ts$/,
];

export const isSource = (rel: string) =>
	/\.([cm]?js|tsx?)$/.test(rel) && !GENERATED.some((skip) => skip.test(rel));

export function sourceFiles(root: string, under: string[] = ["."]): string[] {
	const files: string[] = [];
	const walk = (dir: string) => {
		const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
		for (const entry of entries) {
			const path = join(dir, entry.name);
			const rel = relative(root, path).split("\\").join("/");
			if (entry.isDirectory()) {
				if (SKIP_DIR.has(entry.name)) continue;
				if (entry.name.startsWith(".")) continue;
				walk(path);
			} else if (entry.isFile() && isSource(rel)) {
				files.push(rel);
			}
		}
	};
	for (const start of under) {
		const full = join(root, start);
		const rel = relative(root, full).split("\\").join("/");
		if (/\.[a-z]+$/.test(start)) {
			if (isSource(rel)) files.push(rel);
		} else {
			walk(full);
		}
	}
	return [...new Set(files)].sort();
}

export function commentsOf(source: string, file: string): Comment[] {
	const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false);
	const starts = tree.getLineStarts();
	const lineOf = (pos: number) => tree.getLineAndCharacterOfPosition(pos).line;
	const found = new Map<number, Comment>();
	const take = (
		range: ts.CommentRange,
		holder: Comment["holder"] | undefined,
	) => {
		if (found.has(range.pos)) return;
		const line = lineOf(range.pos);
		const endLine = lineOf(range.end);
		const before = source.slice(starts[line], range.pos).trim();
		const next = starts[endLine + 1] ?? source.length;
		const after = source.slice(range.end, next).trim();
		found.set(range.pos, {
			pos: range.pos,
			end: range.end,
			line: line + 1,
			endLine: endLine + 1,
			text: source.slice(range.pos, range.end),
			wholeLines: before === "" && after === "",
			holder,
		});
	};
	const visit = (node: ts.Node, holder: Comment["holder"] | undefined) => {
		const inside =
			ts.isJsxExpression(node) && !node.expression
				? { pos: node.getStart(tree), end: node.getEnd() }
				: holder;
		if (node.kind !== ts.SyntaxKind.JsxText) {
			for (const range of ts.getLeadingCommentRanges(
				source,
				node.getFullStart(),
			) ?? [])
				take(range, inside);
			for (const range of ts.getTrailingCommentRanges(source, node.getEnd()) ??
				[])
				take(range, holder);
		}
		for (const child of node.getChildren(tree)) visit(child, inside);
	};
	visit(tree, undefined);
	return [...found.values()].sort((a, b) => a.pos - b.pos);
}

export const banned = (source: string, file: string) =>
	commentsOf(source, file).filter((comment) => !stays(comment.text));
