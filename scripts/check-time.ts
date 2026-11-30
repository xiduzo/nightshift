import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "@typescript/typescript6";

const CALENDAR = new Set([
	"getFullYear",
	"getMonth",
	"getDate",
	"getDay",
	"getHours",
	"getMinutes",
	"getSeconds",
	"getMilliseconds",
	"getTimezoneOffset",
	"getUTCFullYear",
	"getUTCMonth",
	"getUTCDate",
	"getUTCDay",
	"getUTCHours",
	"getUTCMinutes",
	"getUTCSeconds",
	"getUTCMilliseconds",
	"setFullYear",
	"setMonth",
	"setDate",
	"setHours",
	"setMinutes",
	"setSeconds",
	"setMilliseconds",
	"setTime",
	"setUTCFullYear",
	"setUTCMonth",
	"setUTCDate",
	"setUTCHours",
	"setUTCMinutes",
	"setUTCSeconds",
	"setUTCMilliseconds",
	"toISOString",
	"toLocaleDateString",
	"toLocaleTimeString",
	"toDateString",
	"toTimeString",
	"toUTCString",
	"getTime",
]);

const DATE_STATICS = new Set(["now", "parse", "UTC"]);
const INTL_CLOCKS = new Set(["DateTimeFormat", "RelativeTimeFormat"]);

const SKIP_DIR = new Set([
	"node_modules",
	"dist",
	".git",
	".turbo",
	"coverage",
	".claude",
]);

export function timeProblems(source: string, file: string): string[] {
	const found: string[] = [];
	const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
	const where = (node: ts.Node) =>
		`${file}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
	const report = (node: ts.Node, call: string) => {
		found.push(`${where(node)} calls \`${call}\`. Use @nightshift/time.`);
	};

	const visit = (node: ts.Node) => {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
			const spec = node.moduleSpecifier;
			if (spec && ts.isStringLiteral(spec) && bannedModule(spec.text)) {
				report(node, `import "${spec.text}"`);
			}
		} else if (
			ts.isCallExpression(node) &&
			node.expression.kind === ts.SyntaxKind.ImportKeyword
		) {
			const [arg] = node.arguments;
			if (arg && ts.isStringLiteral(arg) && bannedModule(arg.text)) {
				report(node, `import("${arg.text}")`);
			}
		} else if (
			ts.isNewExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === "Date"
		) {
			report(node, "new Date");
		} else if (
			ts.isPropertyAccessExpression(node) &&
			ts.isIdentifier(node.expression)
		) {
			if (node.expression.text === "Date" && DATE_STATICS.has(node.name.text)) {
				report(node, `Date.${node.name.text}`);
			} else if (
				node.expression.text === "Intl" &&
				INTL_CLOCKS.has(node.name.text)
			) {
				report(node, `Intl.${node.name.text}`);
			}
		} else if (
			ts.isCallExpression(node) &&
			ts.isPropertyAccessExpression(node.expression) &&
			(CALENDAR.has(node.expression.name.text) || isClockLocaleString(node)) &&
			!isRecordManagerClock(node)
		) {
			report(node, `.${node.expression.name.text}()`);
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return found;
}

const LOCALE_CLOCK = new Set([
	"dateStyle",
	"timeStyle",
	"weekday",
	"era",
	"hour",
	"minute",
	"second",
	"day",
	"month",
	"year",
	"timeZone",
	"hourCycle",
	"dayPeriod",
]);

function isClockLocaleString(node: ts.CallExpression): boolean {
	if (!ts.isPropertyAccessExpression(node.expression)) return false;
	if (node.expression.name.text !== "toLocaleString") return false;
	const receiver = node.expression.expression;
	if (ts.isNewExpression(receiver) || ts.isCallExpression(receiver))
		return true;
	return node.arguments.some(
		(arg) =>
			ts.isObjectLiteralExpression(arg) &&
			arg.properties.some(
				(prop) =>
					ts.isPropertyAssignment(prop) &&
					ts.isIdentifier(prop.name) &&
					LOCALE_CLOCK.has(prop.name.text),
			),
	);
}

function isRecordManagerClock(node: ts.CallExpression): boolean {
	return (
		ts.isPropertyAccessExpression(node.expression) &&
		node.expression.name.text === "getTime" &&
		ts.isAwaitExpression(node.parent)
	);
}

function bannedModule(specifier: string): boolean {
	return (
		specifier === "date-fns" ||
		specifier.startsWith("date-fns/") ||
		specifier === "@date-fns/tz" ||
		specifier.startsWith("@date-fns/tz/") ||
		specifier === "@date-fns/utc" ||
		specifier.startsWith("@date-fns/utc/")
	);
}

export function sourceFiles(root: string): string[] {
	const files: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (SKIP_DIR.has(entry.name)) continue;
			const path = join(dir, entry.name);
			if (entry.isDirectory()) {
				const rel = relative(root, path).split("\\").join("/");
				if (rel === "apps/desktop/.hutch" || rel === "apps/desktop/build") {
					continue;
				}
				walk(path);
				continue;
			}
			if (!/\.tsx?$/.test(entry.name) || entry.name.endsWith(".d.ts")) continue;
			if (entry.name.endsWith(".gen.ts") || entry.name === "env.ts") continue;
			const rel = relative(root, path).split("\\").join("/");
			if (rel.startsWith("packages/time/")) continue;
			files.push(rel);
		}
	};
	walk(root);
	return files;
}

export function debtOf(text: string): string[] {
	return text
		.split("\n")
		.map((line) => line.replace(/#.*/, "").trim())
		.filter((line) => line.length > 0);
}

export function checkTime(root: string, debt: string): string[] {
	const listed = debtOf(debt);
	const dirty = new Set<string>();
	const problems: string[] = [];
	for (const file of sourceFiles(root)) {
		const source = readFileSync(join(root, file), "utf8");
		const found = timeProblems(source, file);
		if (found.length > 0) dirty.add(file);
		if (!listed.includes(file)) problems.push(...found);
	}
	for (const file of listed) {
		const full = join(root, file);
		let exists = false;
		try {
			exists = statSync(full).isFile();
		} catch {
			exists = false;
		}
		if (!exists) {
			problems.push(`scripts/time-debt.txt: ${file} is not a file. Remove it.`);
		} else if (!dirty.has(file)) {
			problems.push(`scripts/time-debt.txt: ${file} is clean. Remove it.`);
		}
	}
	return problems;
}

if (import.meta.main) {
	const root = join(import.meta.dir, "..");
	const debt = readFileSync(join(import.meta.dir, "time-debt.txt"), "utf8");
	const problems = checkTime(root, debt);
	if (problems.length > 0) {
		console.error(
			"Time check failed (docs/steering/STRUCTURE.md, section 7):\n",
		);
		for (const problem of problems) console.error(`- ${problem}`);
		process.exit(1);
	}
	console.log("Time check passed.");
}
