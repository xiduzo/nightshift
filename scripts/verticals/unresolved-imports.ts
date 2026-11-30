import { dirname, join, relative, resolve, sep } from "node:path";

import { aliases, resolveFile, resolverFor } from "./resolve";
import { parse, walk } from "./source-file";

const SUFFIXES = ["ios", "android", "native", "web", "d"];

export const gitEnv = (): Record<string, string | undefined> =>
	Object.fromEntries(
		Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
	);

function generated(root: string, base: string): boolean {
	const file = relative(root, base);
	const files = [file, `${file}.ts`, `${file}.tsx`];
	const git = Bun.spawnSync(["git", "check-ignore", "--", ...files], {
		cwd: root,
		env: gitEnv(),
		stdout: "ignore",
		stderr: "ignore",
	});
	return git.exitCode === 0;
}

export function checkUnresolvedImports(
	root: string,
	workspaces: string[],
): string[] {
	const problems: string[] = [];
	for (const workspace of workspaces) {
		const wsDir = resolve(root, workspace);
		const resolveImport = resolverFor(wsDir);
		const pathAliases = aliases(wsDir);
		const paths: string[] = [];
		walk(wsDir, paths, true);
		for (const path of paths) {
			for (const { specifier: written } of parse(path).imports) {
				const specifier = written.replace(/\?.*$/, "");
				const alias = pathAliases.find((a) => specifier.startsWith(a.prefix));
				if (!specifier.startsWith(".") && !alias) continue;
				if (resolveImport(path, specifier)) continue;
				const base = alias
					? join(alias.target, specifier.slice(alias.prefix.length))
					: resolve(dirname(path), specifier);
				if (
					SUFFIXES.some((suffix) => resolveFile(`${base}.${suffix}`)) ||
					generated(root, base)
				)
					continue;
				problems.push(
					`${relative(root, path).split(sep).join("/")}: imports "${written}", which names no file. Fix the path.`,
				);
			}
		}
	}
	return problems;
}
