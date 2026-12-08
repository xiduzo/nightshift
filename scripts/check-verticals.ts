import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { ENTRY_EXCEPTIONS } from "./check-layers";
import {
	debtList,
	KIND_FOLDER_DEBT,
	linesOf,
	NESTING_DEBT,
} from "./verticals/debt";
import { entryProblems } from "./verticals/entries";
import { checkUnresolvedImports } from "./verticals/unresolved-imports";
import { checkUnusedFiles } from "./verticals/unused-files";
import { checkWorkspace } from "./verticals/workspace";

export {
	aliases,
	entryFiles,
	packageJson,
	resolveFile,
	resolverFor,
} from "./verticals/resolve";
export {
	type Import,
	parse,
	type SourceFile,
	walk,
} from "./verticals/source-file";
export { type Vertical, verticalsOf } from "./verticals/vertical";
export { checkWorkspace, type Options } from "./verticals/workspace";

export const NOT_CHECKED = new Set([
	"packages/ui",
	"packages/ui-native",
	"packages/config",
]);

export function workspacesOf(root: string): string[] {
	const found: string[] = [];
	for (const group of ["apps", "packages"]) {
		const dir = join(root, group);
		if (!existsSync(dir)) continue;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const workspace = `${group}/${entry.name}`;
			if (!entry.isDirectory() || NOT_CHECKED.has(workspace)) continue;
			if (existsSync(join(dir, entry.name, "package.json")))
				found.push(workspace);
		}
	}
	return found.sort();
}

export const LEAF_CONTRACTS: Record<string, Record<string, string[]>> = {
	"apps/desktop": {
		"features/updates": ["update-feeds"],
	},
};

export const PEER_PORTS: Record<
	string,
	Record<string, Record<string, string>>
> = {
	"apps/web": {
		"features/flows": {
			"features/runs": "flows-port",
		},
		"features/projects": {
			"features/agents": "flow-agents-step",
		},
	},
};

export const KNOWN_CYCLES: Record<string, string[]> = {};

export const ENTRY_DIRS: Record<string, string[]> = {
	"apps/web": ["routes"],
	"apps/insights": ["routes"],
	"apps/landing": ["routes"],
	"apps/mobile": ["app"],
	"apps/desktop": ["bun"],
};

export const PENDING_NAMES: Record<string, string[]> = {};

export function checkEntries(
	root: string,
	workspaces: string[],
	{
		exceptions = ENTRY_EXCEPTIONS.map((e) => e.entry),
		pending = PENDING_NAMES,
	}: { exceptions?: string[]; pending?: Record<string, string[]> } = {},
): string[] {
	return entryProblems(root, workspaces, {
		exceptions,
		pending,
		notChecked: NOT_CHECKED,
	});
}

export function checkWorkspaces(root: string, workspaces: string[]): string[] {
	const problems: string[] = [];
	const kindFolderDebt = debtList(root, KIND_FOLDER_DEBT);
	const nestingDebt = debtList(root, NESTING_DEBT);
	const checked = workspacesOf(root);
	for (const [file, lines] of [
		[KIND_FOLDER_DEBT, kindFolderDebt],
		[NESTING_DEBT, nestingDebt],
	] as const) {
		for (const line of lines) {
			if (!checked.some((workspace) => line.startsWith(`${workspace}/`)))
				problems.push(
					`${file}: "${line}" names no path of a checked workspace. Remove the line.`,
				);
		}
	}
	for (const workspace of workspaces) {
		if (!existsSync(join(root, workspace, "package.json"))) {
			problems.push(`${workspace}: is not a workspace.`);
			continue;
		}
		problems.push(
			...checkWorkspace(root, workspace, {
				leafContracts: LEAF_CONTRACTS[workspace],
				peerPorts: PEER_PORTS[workspace],
				entryDirs: ENTRY_DIRS[workspace],
				knownCycles: KNOWN_CYCLES[workspace],
				kindFolderDebt: linesOf(kindFolderDebt, workspace),
				nestingDebt: linesOf(nestingDebt, workspace),
			}),
			...checkUnusedFiles(root, workspace),
		);
	}
	problems.push(...checkEntries(root, workspaces));
	return problems;
}

if (import.meta.main) {
	const started = performance.now();
	const root = join(import.meta.dir, "..");
	const args = process.argv.slice(2);
	const workspaces = args.length ? args : workspacesOf(root);
	const problems = [
		...checkUnresolvedImports(
			root,
			args.length ? args : [...workspaces, ...NOT_CHECKED],
		),
		...checkWorkspaces(root, workspaces),
	];
	if (problems.length) {
		console.error(
			"Vertical check failed (docs/steering/STRUCTURE.md, sections 4 and 5):\n",
		);
		for (const problem of problems) console.error(`- ${problem}`);
		process.exit(1);
	}
	const ms = Math.round(performance.now() - started);
	console.log(`Vertical check passed: ${workspaces.join(", ")} (${ms} ms).`);
}
