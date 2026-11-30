import { join, relative, resolve, sep } from "node:path";

import { isTest } from "../check-layers";
import { entryFiles, packageJson, resolverFor } from "./resolve";
import { parse, walk } from "./source-file";
import { verticalsOf } from "./vertical";

const PLATFORM = /\.(?:ios|android|native|web)(?=\.tsx?$)/;

const siblingKey = (path: string): string =>
	path.replace(PLATFORM, "").replace(/\.tsx?$/, "");

export function checkUnusedFiles(root: string, workspace: string): string[] {
	const wsDir = resolve(root, workspace);
	const app = workspace.replace(/\\/g, "/").startsWith("apps/");
	const verticals = verticalsOf(join(wsDir, "src"), app);
	const resolveImport = resolverFor(wsDir);
	const paths: string[] = [];
	walk(wsDir, paths, true);
	const test = (path: string) => isTest(relative(wsDir, path));

	const used = new Set<string>();
	const byTest = new Set<string>();
	for (const path of paths) {
		for (const { specifier } of parse(path).imports) {
			const target = resolveImport(path, specifier);
			if (!target || target === path) continue;
			(test(path) ? byTest : used).add(siblingKey(target));
		}
	}

	const entries = entryFiles(wsDir);
	const scripts = Object.values(packageJson(wsDir).scripts ?? {});
	const problems: string[] = [];
	for (const path of paths) {
		if (test(path) || entries.has(path)) continue;
		if (!verticals.some((v) => path.startsWith(`${v.dir}${sep}`))) continue;
		const key = siblingKey(path);
		if (used.has(key)) continue;
		const inWorkspace = relative(wsDir, path).split(sep).join("/");
		if (scripts.some((command) => command.includes(inWorkspace))) continue;
		const only = byTest.has(key);
		problems.push(
			`${relative(root, path).split(sep).join("/")}: no production file imports it${only ? ", only a test does" : ""}. Remove it${only ? " with its test" : ""}, or import it where it is used.`,
		);
	}
	return problems;
}
