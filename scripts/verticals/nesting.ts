import { readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

import type { Finding } from "./debt";
import { resolveFile } from "./resolve";
import { type SourceFile, skipped } from "./source-file";
import type { Vertical } from "./vertical";

export const MAX_FILES = 25;
export const MAX_LINES = 5000;

const RINGS = new Set(["domain", "application", "adapters"]);
const ADAPTER_RINGS = new Set(["in", "out"]);
const NO_RINGS = new Set<string>();

type Size = { files: number; lines: number };

type Unit = {
	name: string;
	dir: string;
	barrel?: string;
	parent?: Unit;
	rings: Set<string>;
	plain: string[];
	total: Size;
	own: Size;
};

export type Workspace = {
	verticals: Vertical[];
	files: Map<string, SourceFile>;
	entries: Set<string>;
	resolveImport: (from: string, specifier: string) => string | undefined;
	exportsOf: (path: string) => string[];
	rel: (path: string) => string;
};

const inside = (dir: string, path: string) => path.startsWith(`${dir}${sep}`);
const over = (size: Size) => size.files > MAX_FILES || size.lines > MAX_LINES;
const count = (size: Size) =>
	`${size.files} source files and ${size.lines} lines`;

function unitsOf(vertical: Vertical, files: Workspace["files"]): Unit[] {
	const units: Unit[] = [];
	const folders = (dir: string) =>
		readdirSync(dir, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && !skipped(entry.name))
			.map((entry) => entry.name)
			.sort();
	const barrelOf = (dir: string) => {
		const barrel = resolveFile(join(dir, "index"));
		return barrel && files.get(barrel)?.test === false ? barrel : undefined;
	};
	const add = (dir: string, barrel?: string, parent?: Unit): void => {
		const path = relative(vertical.dir, dir).split(sep).join("/");
		const unit: Unit = {
			name: path ? `${vertical.name}/${path}` : vertical.name,
			dir,
			barrel,
			parent,
			rings: new Set(),
			plain: [],
			total: { files: 0, lines: 0 },
			own: { files: 0, lines: 0 },
		};
		units.push(unit);
		direct(dir, unit, RINGS);
	};
	const direct = (dir: string, unit: Unit, rings: Set<string>): void => {
		for (const name of folders(dir)) {
			const path = join(dir, name);
			if (rings.has(name)) {
				unit.rings.add(path);
				direct(path, unit, name === "adapters" ? ADAPTER_RINGS : NO_RINGS);
				continue;
			}
			const barrel = barrelOf(path);
			if (barrel) add(path, barrel, unit);
			else {
				unit.plain.push(path);
				below(path, unit);
			}
		}
	};
	const below = (dir: string, unit: Unit): void => {
		for (const name of folders(dir)) {
			const path = join(dir, name);
			const barrel = barrelOf(path);
			if (barrel) add(path, barrel, unit);
			else below(path, unit);
		}
	};
	add(vertical.dir, vertical.barrel);
	return units;
}

export function nestingFindings(workspace: Workspace): Finding[] {
	const { files, resolveImport, rel } = workspace;
	const units = [...workspace.verticals]
		.sort((a, b) => (a.dir < b.dir ? -1 : 1))
		.flatMap((vertical) => unitsOf(vertical, files));

	const homes = new Map<string, Unit | undefined>();
	const homeOf = (path: string): Unit | undefined => {
		const dir = dirname(path);
		if (!homes.has(dir)) {
			let home: Unit | undefined;
			for (const unit of units)
				if (inside(unit.dir, path) && unit.dir.length > (home?.dir.length ?? 0))
					home = unit;
			homes.set(dir, home);
		}
		return homes.get(dir);
	};

	const used = new Map<string, Set<string> | "all">();
	const markUsed = (barrel: string, names: string[] | "all") => {
		const current = used.get(barrel);
		if (current === "all") return;
		if (names === "all") {
			used.set(barrel, "all");
			return;
		}
		const set = current ?? new Set<string>();
		for (const name of names) set.add(name);
		used.set(barrel, set);
	};

	const found: Finding[] = [];
	const deep = new Set<string>();
	for (const file of files.values()) {
		if (file.test) continue;
		const home = homeOf(file.path);
		for (let unit = home; unit; unit = unit.parent) {
			unit.total.files += 1;
			unit.total.lines += file.lines;
		}
		if (
			home &&
			(dirname(file.path) === home.dir || home.rings.has(dirname(file.path)))
		) {
			home.own.files += 1;
			home.own.lines += file.lines;
		}

		for (const imported of file.imports) {
			const target = resolveImport(file.path, imported.specifier);
			const to = target ? homeOf(target) : undefined;
			if (!target || !to) continue;
			let gate: Unit | undefined;
			let vertical = to;
			for (; vertical.parent; vertical = vertical.parent)
				if (!inside(vertical.dir, file.path)) gate = vertical;
			if (!gate || !inside(vertical.dir, file.path)) continue;
			if (target === gate.barrel) {
				markUsed(target, imported.names);
				continue;
			}
			const line = `${rel(file.path)} -> ${rel(gate.dir)}`;
			if (deep.has(line)) continue;
			deep.add(line);
			const barrel = relative(dirname(file.path), gate.dir)
				.split(sep)
				.join("/");
			found.push({
				line,
				message: `${rel(file.path)}: imports "${imported.specifier}" past the barrel of ${gate.name}, a sub-vertical. Import "${barrel.startsWith(".") ? barrel : `./${barrel}`}" instead.`,
			});
		}
	}

	for (const unit of units) {
		if (unit.parent && unit.barrel) {
			const barrel = rel(unit.barrel);
			if (files.get(unit.barrel)?.onlyImportsAndExports === false) {
				found.push({
					line: `${barrel} holds code`,
					message: `${barrel}: a barrel holds only import and export statements. Move the code into a file of ${unit.name} and export it from there.`,
				});
			}
			const uses = used.get(unit.barrel);
			if (uses !== "all" && !workspace.entries.has(unit.barrel)) {
				const names = [...new Set(workspace.exportsOf(unit.barrel))].sort();
				for (const name of names.filter((name) => !uses?.has(name))) {
					found.push({
						line: `${barrel} exports ${name}`,
						message: `${barrel}: nothing outside ${unit.name} imports "${name}". Take it off the barrel.`,
					});
				}
			}
		}

		if (!over(unit.total)) continue;
		const kind = unit.parent ? "sub-vertical" : "vertical";
		if (over(unit.own)) {
			found.push({
				line: rel(unit.dir),
				message: `${rel(unit.dir)}/: the ${kind} ${unit.name} holds ${count(unit.own)} of its own, outside a sub-vertical. The limit is ${MAX_FILES} source files and ${MAX_LINES} lines (tests do not count). Split it into sub-verticals by sub-domain: folders with their own index.ts.`,
			});
		}
		for (const folder of unit.plain) {
			const holdsSource = [...files.values()].some(
				(file) => !file.test && inside(folder, file.path),
			);
			if (!holdsSource) continue;
			found.push({
				line: rel(folder),
				message: `${rel(folder)}/: has no index.ts. The ${kind} ${unit.name} holds ${count(unit.total)}, over the limit of ${MAX_FILES} source files and ${MAX_LINES} lines (tests do not count). So each folder in it is a sub-vertical: add a barrel that exports what the rest of ${unit.name} uses.`,
			});
		}
	}
	return found;
}
