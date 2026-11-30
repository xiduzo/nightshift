import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const EXAMPLES: Record<string, string> = {
	"apps/desktop/artifacts": "build output of the desktop app",
	"apps/desktop/.hutch": "the build cache of the desktop app",
	"apps/web/src/hooks": "a folder that must not exist",
	"apps/web/src/components": "a folder that must not exist",
	"docs/private": "a folder of an example project",
	"docs/standaard": "a folder of an example project",
	"examples/starters": "an old name, named as history",
	"docs/README.md": "a file of the turbo package",
	"turbo/package.json": "a file of the turbo package",
};

const ROOT_DOCS = ["README.md", "CONTRIBUTING.md", "AGENTS.md", "SECURITY.md"];

export function livingDocs(files: string[]): string[] {
	return files.filter(
		(file) =>
			ROOT_DOCS.includes(file) ||
			file === "lefthook.yml" ||
			file.startsWith(".github/") ||
			/^docs\/(?:(?:steering|product)\/)?[^/]+\.md$/.test(file),
	);
}

export type Mention = { line: number; path: string };

const URL = /\b[a-z][a-z0-9+.-]*:\/\/\S+/g;
const PART = String.raw`(?:[\w.@+$*-]|<[\w -]+>|\[[\w.-]+\]|\{[\w,.* -]+\})+`;
const MENTION = new RegExp(
	String.raw`(?<![\w@./:<{[$*-])((?:\.github|[A-Za-z][\w.-]*)(?:/${PART})+)`,
	"g",
);

export function pathMentions(text: string): Mention[] {
	const found: Mention[] = [];
	text.split("\n").forEach((raw, index) => {
		const line = raw.replace(URL, " ");
		for (const match of line.matchAll(MENTION)) {
			const path = (match[1] as string)
				.replace(/[.,:;]+$/, "")
				.replace(/:\d+(?:-\d+)?$/, "")
				.replace(/\/+$/, "");
			if (path.includes("/")) found.push({ line: index + 1, path });
		}
	});
	return found;
}

const isPattern = (path: string) => /[*<{]/.test(path);

function patternOf(path: string): string {
	const within = (text: string) =>
		text
			.replace(/[.+^$()|[\]\\]/g, "\\$&")
			.replace(
				/\{([^}]+)\}/g,
				(_, list: string) => `(?:${list.split(",").join("|")})`,
			)
			.replace(/\*/g, "[^/]*")
			.replace(/<[^>]+>/g, "[^/]+");
	return path
		.split(/\*\*\/?/)
		.map(within)
		.join(".*");
}

function fixedPart(path: string): string {
	const at = path.search(/[*<{]/);
	if (at < 0) return path;
	return path.slice(0, at).replace(/\/[^/]*$/, "");
}

export type DocPathInput = {
	docs: Record<string, string>;
	files: string[];
	ignored?: (path: string) => boolean;
	examples?: Record<string, string>;
};

export function docPathProblems(input: DocPathInput): string[] {
	const { docs, files } = input;
	const examples = input.examples ?? EXAMPLES;
	const ignored = input.ignored ?? (() => false);

	const entries = new Set<string>();
	for (const file of files) {
		const parts = file.split("/");
		for (let i = 1; i <= parts.length; i++) {
			entries.add(parts.slice(0, i).join("/"));
		}
	}
	const all = [...entries];
	const top = new Set(all.filter((entry) => !entry.includes("/")));

	const fromRoot = (path: string): boolean => {
		if (!isPattern(path)) return entries.has(path);
		const shape = new RegExp(`^${patternOf(path)}(?:/|$)`);
		return all.some((entry) => shape.test(entry));
	};
	const atTheEnd = (path: string): boolean => {
		if (!isPattern(path)) {
			return files.some((file) => file === path || file.endsWith(`/${path}`));
		}
		const shape = new RegExp(`(?:^|/)${patternOf(path)}$`);
		return files.some((file) => shape.test(file));
	};

	const used = new Set<string>();
	const exampleOf = (path: string): boolean => {
		for (const key of Object.keys(examples)) {
			if (path === key || path.startsWith(`${key}/`)) {
				used.add(key);
				return true;
			}
		}
		return false;
	};

	const problems: string[] = [];
	for (const doc of Object.keys(docs).sort()) {
		const folder = dirname(doc);
		for (const { line, path } of pathMentions(docs[doc] as string)) {
			const first = path.split("/")[0] as string;
			if (top.has(first)) {
				if (fromRoot(path)) continue;
				if (folder !== "." && fromRoot(`${folder}/${path}`)) continue;
				if (exampleOf(path) || ignored(fixedPart(path))) continue;
				problems.push(
					`${doc}:${line} names \`${path}\`. The repository has no such file or folder.`,
				);
			} else if (/\.tsx?$/.test(path)) {
				if (atTheEnd(path) || exampleOf(path)) continue;
				problems.push(
					`${doc}:${line} names \`${path}\`. No file of the repository ends with that path.`,
				);
			}
		}
	}
	for (const key of Object.keys(examples)) {
		if (!used.has(key)) {
			problems.push(
				`scripts/check-doc-paths.ts: no doc needs the example \`${key}\` any more. Remove it from EXAMPLES.`,
			);
		}
	}
	return problems;
}

function git(root: string, args: string[]): { ok: boolean; lines: string[] } {
	const result = Bun.spawnSync(["git", ...args], { cwd: root });
	const lines = result.stdout.toString().split("\n").filter(Boolean);
	return { ok: result.exitCode === 0, lines };
}

export function checkDocPaths(root: string): string[] {
	const files = git(root, [
		"ls-files",
		"--cached",
		"--others",
		"--exclude-standard",
	]).lines;
	const docs: Record<string, string> = {};
	for (const doc of livingDocs(files)) {
		docs[doc] = readFileSync(join(root, doc), "utf8");
	}
	const ignored = (path: string) =>
		git(root, ["check-ignore", "-q", "--", path]).ok;
	return docPathProblems({ docs, files, ignored });
}

if (import.meta.main) {
	const problems = checkDocPaths(join(import.meta.dir, ".."));
	if (problems.length > 0) {
		console.error(
			"Doc path check failed (docs/steering/STRUCTURE.md, section 7):\n",
		);
		for (const problem of problems) console.error(`  ${problem}`);
		console.error(
			"\nWrite the path the file has now. A path that a doc names as an example goes in EXAMPLES of scripts/check-doc-paths.ts, with the reason.",
		);
		process.exit(1);
	}
	console.log("Doc paths OK.");
}
