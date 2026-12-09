import { copyFile, lstat, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import type { WorktreeChanges, WorktreeFileChange } from "../log";
import { type Git, GitError, type GitRunOptions, gitOrThrow } from "./git";
import { objectId } from "./git-names";

export type ChangeLimits = {
	untrackedFiles: number;
	untrackedBytes: number;
	files: number;
	filePatchBytes: number;
	stepPatchBytes: number;
	patchLines: number;
	timeoutMs: number;
};

export const CHANGE_LIMITS: ChangeLimits = {
	untrackedFiles: 10_000,
	untrackedBytes: 100 * 1024 * 1024,
	files: 1_000,
	filePatchBytes: 64 * 1024,
	stepPatchBytes: 512 * 1024,
	patchLines: 2_000,
	timeoutMs: 60_000,
};

const COUNTS_ONLY = new Set([
	"bun.lock",
	"bun.lockb",
	"package-lock.json",
	"npm-shrinkwrap.json",
	"yarn.lock",
	"pnpm-lock.yaml",
	"deno.lock",
	"Cargo.lock",
	"Gemfile.lock",
	"composer.lock",
	"poetry.lock",
	"Pipfile.lock",
	"uv.lock",
	"pdm.lock",
	"go.sum",
	"Podfile.lock",
	"Package.resolved",
	"mix.lock",
	"pubspec.lock",
	"flake.lock",
	"packages.lock.json",
	"gradle.lockfile",
]);

export class WorktreeTooLargeError extends Error {
	constructor(cwd: string, what: string) {
		super(`${cwd} has ${what}: no snapshot of its files.`);
		this.name = "WorktreeTooLargeError";
	}
}

export function createWorktreeSnapshots(
	git: Git,
	limits: ChangeLimits = CHANGE_LIMITS,
) {
	const run = (cwd: string, args: string[], options: GitRunOptions = {}) =>
		git.run(cwd, args, { timeoutMs: limits.timeoutMs, ...options });
	const must = async (
		cwd: string,
		args: string[],
		options: GitRunOptions = {},
	) => {
		const result = await run(cwd, args, options);
		if (result.exitCode !== 0 && !result.cut) {
			throw new GitError(args, result.exitCode, result.stderr);
		}
		return result;
	};

	async function checkUntracked(cwd: string): Promise<void> {
		const listed = await must(
			cwd,
			["ls-files", "-z", "--others", "--exclude-standard"],
			{ maxOutputBytes: limits.untrackedFiles * 512 },
		);
		const paths = listed.stdout.split("\0").filter(Boolean);
		if (listed.cut || paths.length > limits.untrackedFiles) {
			throw new WorktreeTooLargeError(cwd, "too many new files");
		}
		let bytes = 0;
		for (let at = 0; at < paths.length; at += 256) {
			const sizes = await Promise.all(
				paths.slice(at, at + 256).map((path) =>
					lstat(join(cwd, path)).then(
						(found) => found.size,
						() => 0,
					),
				),
			);
			for (const size of sizes) bytes += size;
			if (bytes > limits.untrackedBytes) {
				throw new WorktreeTooLargeError(cwd, "too many bytes of new files");
			}
		}
	}

	async function snapshotTree(
		cwd: string,
		{ refresh }: { refresh: boolean },
	): Promise<string> {
		const folder = await mkdtemp(join(tmpdir(), "nightshift-snapshot-"));
		const copy = join(folder, "index");
		try {
			await allDone([checkUntracked(cwd), copyIndex(cwd, copy, refresh)]);
			const env = { GIT_INDEX_FILE: copy };
			await must(cwd, ["add", "-A"], { env });
			return (await must(cwd, ["write-tree"], { env })).stdout;
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	}

	async function copyIndex(
		cwd: string,
		copy: string,
		refresh: boolean,
	): Promise<void> {
		const [path] = await Promise.all([
			gitOrThrow(git, cwd, ["rev-parse", "--git-path", "index"]),
			refresh ? run(cwd, ["update-index", "-q", "--refresh"]) : null,
		]);
		await copyFile(resolve(cwd, path || ".git/index"), copy).catch(
			(error: NodeJS.ErrnoException) => {
				if (error.code !== "ENOENT") throw error;
			},
		);
	}

	async function treeChanges(
		cwd: string,
		from: string,
		to: string,
	): Promise<WorktreeChanges> {
		objectId(from);
		objectId(to);
		if (from === to) return { tree: to, files: [] };
		const tree = ["diff-tree", "-r", "-z", "-M", "--no-commit-id"];
		const [statuses, counts] = await Promise.all([
			must(cwd, [...tree, "--name-status", from, to]),
			must(cwd, [...tree, "--numstat", from, to]),
		]);
		const all = joinCounts(
			parseNameStatus(statuses.stdout),
			parseNumstat(counts.stdout),
		).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
		const files = all.slice(0, limits.files);
		await addPatches(cwd, from, to, files);
		return {
			tree: to,
			files,
			...(all.length > files.length
				? { omitted: all.length - files.length }
				: {}),
		};
	}

	async function addPatches(
		cwd: string,
		from: string,
		to: string,
		files: WorktreeFileChange[],
	): Promise<void> {
		const wanted: WorktreeFileChange[] = [];
		for (const file of files) {
			if (file.binary) continue;
			if (
				COUNTS_ONLY.has(basename(file.path)) ||
				file.added + file.removed > limits.patchLines
			) {
				file.truncated = true;
				continue;
			}
			wanted.push(file);
		}
		if (wanted.length === 0) return;
		const paths = wanted.flatMap((file) =>
			file.oldPath ? [file.oldPath, file.path] : [file.path],
		);
		const headers = paths.reduce(
			(sum, path) => sum + 4 * byteLength(path) + 160,
			0,
		);
		const out = await must(
			cwd,
			[
				"-c",
				"core.quotePath=false",
				"diff-tree",
				"-r",
				"-p",
				"-M",
				"--no-commit-id",
				"--no-color",
				"--no-ext-diff",
				"--no-textconv",
				"--src-prefix=a/",
				"--dst-prefix=b/",
				from,
				to,
				"--",
				...paths,
			],
			{
				env: { GIT_LITERAL_PATHSPECS: "1" },
				maxOutputBytes: limits.stepPatchBytes * 2 + headers,
			},
		);
		const blocks = splitPatch(out.stdout);
		const byPath = new Map(blocks.map((block) => [block.path, block.hunks]));
		const cutPath = out.cut ? blocks.at(-1)?.path : undefined;
		let budget = limits.stepPatchBytes;
		for (const file of wanted) {
			const found = byPath.get(file.path);
			if (found === undefined) {
				if (out.cut) file.truncated = true;
				continue;
			}
			if (found === null) continue;
			let patch = file.path === cutPath ? withoutLastLine(found) : found;
			let cut = file.path === cutPath;
			if (byteLength(patch) > limits.filePatchBytes) {
				patch = withoutLastLine(cutToBytes(patch, limits.filePatchBytes));
				cut = true;
			}
			const size = byteLength(patch);
			if (patch === "" || size > budget) {
				file.truncated = true;
				continue;
			}
			budget -= size;
			file.patch = patch;
			if (cut) file.truncated = true;
		}
	}

	return { snapshotTree, treeChanges };
}

async function allDone(work: Promise<void>[]): Promise<void> {
	const failed = (await Promise.allSettled(work)).find(
		(result) => result.status === "rejected",
	);
	if (failed) throw failed.reason;
}

const STATUS: Record<string, WorktreeFileChange["status"]> = {
	A: "added",
	C: "added",
	D: "deleted",
	M: "modified",
	R: "renamed",
	T: "modified",
	U: "modified",
	X: "modified",
};

function parseNameStatus(
	text: string,
): Pick<WorktreeFileChange, "path" | "oldPath" | "status">[] {
	const tokens = text.split("\0");
	const files: Pick<WorktreeFileChange, "path" | "oldPath" | "status">[] = [];
	for (let at = 0; at < tokens.length; ) {
		const code = tokens[at++]?.trim();
		if (!code) continue;
		const letter = code[0] ?? "M";
		if (letter === "R" || letter === "C") {
			const oldPath = tokens[at++] ?? "";
			const path = tokens[at++] ?? "";
			files.push(
				letter === "R"
					? { path, oldPath, status: "renamed" }
					: { path, status: "added" },
			);
		} else {
			files.push({
				path: tokens[at++] ?? "",
				status: STATUS[letter] ?? "modified",
			});
		}
	}
	return files.filter((file) => file.path !== "");
}

type Counts = { added: number; removed: number; binary: boolean };

function parseNumstat(text: string): Map<string, Counts> {
	const tokens = text.split("\0");
	const counts = new Map<string, Counts>();
	for (let at = 0; at < tokens.length; ) {
		const line = tokens[at++] ?? "";
		const match = /^\s*(-|\d+)\t(-|\d+)\t(.*)$/s.exec(line);
		if (!match) continue;
		let path = match[3] ?? "";
		if (path === "") {
			at++;
			path = tokens[at++] ?? "";
		}
		const binary = match[1] === "-" || match[2] === "-";
		counts.set(path, {
			added: binary ? 0 : Number(match[1]),
			removed: binary ? 0 : Number(match[2]),
			binary,
		});
	}
	return counts;
}

function joinCounts(
	files: Pick<WorktreeFileChange, "path" | "oldPath" | "status">[],
	counts: Map<string, Counts>,
): WorktreeFileChange[] {
	return files.map((file) => {
		const found = counts.get(file.path);
		return {
			path: file.path,
			...(file.oldPath ? { oldPath: file.oldPath } : {}),
			status: file.status,
			added: found?.added ?? 0,
			removed: found?.removed ?? 0,
			...(found?.binary ? { binary: true as const } : {}),
		};
	});
}

export function splitPatch(
	text: string,
): { path: string; hunks: string | null }[] {
	const files: { path: string; hunks: string | null }[] = [];
	for (const block of text.split(/^(?=diff --git )/m)) {
		if (!block.startsWith("diff --git ")) continue;
		const lines = block.replace(/\n$/, "").split("\n");
		const header = lines[0] ?? "";
		const start = lines.findIndex((line) => line.startsWith("@@"));
		const head = start < 0 ? lines : lines.slice(0, start);
		const renamed = head.find((line) => line.startsWith("rename to "));
		const path = renamed
			? unquote(renamed.slice("rename to ".length))
			: headerPath(header.slice("diff --git ".length));
		if (path === null) continue;
		files.push({
			path,
			hunks: start < 0 ? null : lines.slice(start).join("\n"),
		});
	}
	return files;
}

function headerPath(rest: string): string | null {
	if (rest.startsWith('"')) {
		const [, second] = quotedPair(rest);
		return second?.startsWith("b/") ? second.slice(2) : null;
	}
	if (!rest.startsWith("a/")) return null;
	const size = (rest.length - 5) / 2;
	if (!Number.isInteger(size) || size < 1) return null;
	const path = rest.slice(2, 2 + size);
	return rest.slice(2 + size) === ` b/${path}` ? path : null;
}

function quotedPair(rest: string): [string, string | undefined] {
	const end = closingQuote(rest);
	const first = unquote(rest.slice(0, end + 1));
	const tail = rest.slice(end + 2);
	return [first, unquote(tail)];
}

function closingQuote(text: string): number {
	for (let at = 1; at < text.length; at++) {
		if (text[at] === "\\") at++;
		else if (text[at] === '"') return at;
	}
	return text.length - 1;
}

const ESCAPES: Record<string, string> = {
	a: "\x07",
	b: "\b",
	t: "\t",
	n: "\n",
	v: "\v",
	f: "\f",
	r: "\r",
	'"': '"',
	"\\": "\\",
};

function unquote(text: string): string {
	if (!text.startsWith('"') || !text.endsWith('"') || text.length < 2) {
		return text;
	}
	const bytes: number[] = [];
	const body = text.slice(1, -1);
	for (let at = 0; at < body.length; at++) {
		const char = body[at] ?? "";
		if (char !== "\\") {
			bytes.push(...Buffer.from(char, "utf8"));
			continue;
		}
		const next = body[at + 1] ?? "";
		const octal = /^[0-7]{3}/.exec(body.slice(at + 1));
		if (octal) {
			bytes.push(Number.parseInt(octal[0], 8));
			at += 3;
		} else {
			bytes.push(...Buffer.from(ESCAPES[next] ?? next, "utf8"));
			at += 1;
		}
	}
	return Buffer.from(bytes).toString("utf8");
}

function byteLength(text: string): number {
	return Buffer.byteLength(text, "utf8");
}

function cutToBytes(text: string, bytes: number): string {
	return Buffer.from(text, "utf8")
		.subarray(0, bytes)
		.toString("utf8")
		.replace(/�$/, "");
}

function withoutLastLine(text: string): string {
	const end = text.lastIndexOf("\n");
	return end < 0 ? "" : text.slice(0, end);
}
