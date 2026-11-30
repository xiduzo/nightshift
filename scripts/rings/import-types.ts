import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

import ts from "@typescript/typescript6";

import { PACKAGE_KERNEL, SERVER_PACKAGES } from "../../.dependency-cruiser.mjs";
import { isTest } from "../check-layers";
import { resolveFile } from "../verticals/resolve";
import { walk } from "../verticals/source-file";
import { KERNEL_RULE, type RingViolation } from "./imports";

const IN_RING = /\/src\/.+?\/(?:domain|application|adapters\/in)\//;
const IN_ADAPTERS_OUT = /\/src\/.+\/adapters\/out\//;

function importTypes(path: string, text: string): string[] {
	if (!text.includes("import(")) return [];
	const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
	const found: string[] = [];
	const visit = (node: ts.Node): void => {
		if (
			ts.isImportTypeNode(node) &&
			ts.isLiteralTypeNode(node.argument) &&
			ts.isStringLiteral(node.argument.literal)
		)
			found.push(node.argument.literal.text);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return found;
}

export function importTypeViolations(root: string): RingViolation[] {
	const violations: RingViolation[] = [];
	for (const pkg of SERVER_PACKAGES) {
		const src = join(root, "packages", pkg, "src");
		if (!existsSync(src)) continue;
		const files: string[] = [];
		walk(src, files);
		const verticalOf = (path: string) =>
			`${pkg}/${relative(src, path).split(sep)[0]}`;
		const kernel = PACKAGE_KERNEL[pkg] ?? [];
		for (const path of files) {
			const file = relative(root, path).split(sep).join("/");
			const test = isTest(relative(src, path));
			const inKernel =
				!test && kernel.includes(relative(src, path).split(sep)[0] as string);
			for (const specifier of importTypes(path, readFileSync(path, "utf8"))) {
				const target = specifier.startsWith(".")
					? resolveFile(resolve(dirname(path), specifier))
					: undefined;
				const adapter =
					target && IN_ADAPTERS_OUT.test(target.split(sep).join("/")) && !test;
				if (!IN_RING.test(`/${file}`) && !adapter && !inKernel) continue;
				violations.push({
					rule: inKernel ? KERNEL_RULE : "import-type",
					vertical: verticalOf(adapter && target ? target : path),
					file,
					message: `${file}: writes a type as import("${specifier}"). Write an "import type" statement: the ring rules read it.`,
				});
			}
		}
	}
	return violations;
}
