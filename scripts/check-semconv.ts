import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "@typescript/typescript6";

const SKIP_DIR = new Set([
	"node_modules",
	"dist",
	".git",
	".turbo",
	"coverage",
	".claude",
]);

const GEN_AI = ["gen", "ai"].join("_");
const NIGHTSHIFT = ["night", "shift"].join("");

const NAME = new RegExp(
	`(?<![A-Za-z0-9_])(?:${GEN_AI}|${NIGHTSHIFT})(?:\\.[a-z][a-z0-9_]*)+(?![A-Za-z0-9_-])`,
	"g",
);

const PRODUCT = new Set([
	"appearance",
	"assistant",
	"db",
	"desktop",
	"example",
	"glance",
	"invalid",
	"json",
	"notifications",
	"service",
	"space",
	"sqlite",
	"ts",
	"tsx",
]);

function banned(text: string): boolean {
	const hits = text.match(NAME);
	if (!hits) return false;
	return hits.some((token) => {
		const namespace = token.slice(0, token.indexOf("."));
		if (namespace === GEN_AI) return true;
		const segment = token.split(".")[1] ?? "";
		return !PRODUCT.has(segment);
	});
}

export function semconvProblems(source: string, file: string): string[] {
	const found: string[] = [];
	const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
	const where = (node: ts.Node) =>
		`${file}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
	const report = (node: ts.Node, text: string) => {
		if (!banned(text)) return;
		found.push(
			`${where(node)} has a semantic-convention string. Import it from @nightshift/semconv.`,
		);
	};
	const visit = (node: ts.Node) => {
		if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
			report(node, node.text);
		} else if (
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node)
		) {
			report(node, node.text);
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return found;
}

function skipped(root: string, path: string): boolean {
	const rel = relative(root, path).split("\\").join("/");
	return (
		rel === "apps/desktop/.hutch" ||
		rel === "apps/desktop/build" ||
		rel.startsWith("packages/semconv/") ||
		rel.startsWith("packages/telemetry/registry/")
	);
}

export function sourceFiles(root: string): string[] {
	const files: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (SKIP_DIR.has(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (skipped(root, path)) continue;
				walk(path);
				continue;
			}
			if (!/\.tsx?$/.test(entry.name) || entry.name.endsWith(".d.ts")) continue;
			if (skipped(root, path)) continue;
			files.push(relative(root, path).split("\\").join("/"));
		}
	};
	walk(root);
	return files;
}

export function checkSemconv(root: string): string[] {
	const problems: string[] = [];
	for (const file of sourceFiles(root)) {
		const source = readFileSync(join(root, file), "utf8");
		problems.push(...semconvProblems(source, file));
	}
	return problems;
}

if (import.meta.main) {
	const root = join(import.meta.dir, "..");
	const problems = checkSemconv(root);
	if (problems.length > 0) {
		console.error(
			"Semantic convention check failed (docs/steering/STRUCTURE.md, section 7):\n",
		);
		for (const problem of problems) console.error(`- ${problem}`);
		process.exit(1);
	}
	console.log("Semantic convention check passed.");
}
