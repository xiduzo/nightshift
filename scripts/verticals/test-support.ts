import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const roots: string[] = [];

export function writeTree(files: Record<string, string>): string {
	const root = mkdtempSync(join(tmpdir(), "check-verticals-"));
	roots.push(root);
	for (const [path, text] of Object.entries(files)) {
		const full = join(root, path);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, text);
	}
	return root;
}

export function removeTrees(): void {
	for (const root of roots.splice(0))
		rmSync(root, { recursive: true, force: true });
}

export const inWorkspace = (
	workspace: string,
	files: Record<string, string>,
): Record<string, string> =>
	Object.fromEntries(
		Object.entries(files).map(([path, text]) => [`${workspace}/${path}`, text]),
	);

export const sourceFiles = (
	dir: string,
	count: number,
	extension = ".ts",
): Record<string, string> =>
	Object.fromEntries(
		Array.from({ length: count }, (_, i) => [
			`${dir}/part-${i}${extension}`,
			`export const part${i} = ${i};\n`,
		]),
	);

export const longFile = (name: string, lines: number): string =>
	`${"// One more line.\n".repeat(lines - 1)}export const ${name} = 1;\n`;
