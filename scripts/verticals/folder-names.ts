import { readdirSync } from "node:fs";
import { join } from "node:path";

import type { Finding } from "./debt";
import { skipped } from "./source-file";
import type { Vertical } from "./vertical";

export const KIND_BUCKETS = new Set([
	"lib",
	"utils",
	"helpers",
	"hooks",
	"components",
	"types",
	"common",
	"misc",
]);

export const KIND_FOLDERS = new Set([...KIND_BUCKETS, "queries", "mutations"]);

export const CATCH_ALL_FOLDERS = new Set([
	"utils",
	"util",
	"helpers",
	"helper",
	"common",
	"misc",
]);
export const CATCH_ALL_FILES = new Set([...CATCH_ALL_FOLDERS, "shared"]);

export function kindFolderFindings(
	verticals: Vertical[],
	rel: (path: string) => string,
): Finding[] {
	const found: Finding[] = [];
	const visit = (dir: string, vertical: Vertical): void => {
		const folders = readdirSync(dir, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && !skipped(entry.name))
			.map((entry) => entry.name)
			.sort();
		for (const name of folders) {
			const path = join(dir, name);
			if (KIND_FOLDERS.has(name) && !CATCH_ALL_FOLDERS.has(name)) {
				found.push({
					line: rel(path),
					message: `${rel(path)}/: "${name}" is a kind folder inside the vertical ${vertical.name}. Name a folder for its sub-domain, and move each file into the sub-domain that uses it.`,
				});
			}
			visit(path, vertical);
		}
	};
	for (const vertical of [...verticals].sort((a, b) =>
		a.dir < b.dir ? -1 : 1,
	))
		visit(vertical.dir, vertical);
	return found;
}
