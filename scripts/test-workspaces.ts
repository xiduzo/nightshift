import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const SKIP = new Set(["node_modules", "dist", ".hutch"]);

export function runsInCi(name: string): boolean {
	return (
		(name.endsWith(".test.ts") || name.endsWith(".test.tsx")) &&
		!name.endsWith(".live.test.ts")
	);
}

function hasTest(dir: string): boolean {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (!SKIP.has(entry.name) && hasTest(join(dir, entry.name))) return true;
		} else if (entry.isFile() && runsInCi(entry.name)) {
			return true;
		}
	}
	return false;
}

export function testWorkspaces(root: string): string[] {
	const found: string[] = [];
	for (const group of ["apps", "packages"]) {
		const dir = join(root, group);
		if (!existsSync(dir)) continue;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (!entry.isDirectory()) continue;
			const workspace = join(dir, entry.name);
			if (!existsSync(join(workspace, "package.json"))) continue;
			if (hasTest(workspace)) found.push(`${group}/${entry.name}`);
		}
	}
	return found.sort();
}

if (import.meta.main) {
	console.log(JSON.stringify(testWorkspaces(join(import.meta.dir, ".."))));
}
