/** @filledBy <package>` */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PACKAGE_KERNEL, SERVER_PACKAGES } from "../.dependency-cruiser.mjs";
import { MECHANISM, VERTICALS } from "./capabilities";
import { debtOf } from "./check-time";
import { databasePortsOf, databaseTwins } from "./rings/database-ports";
import { decisionOffences } from "./rings/decides";
import {
	portProblems,
	twinReadersOf,
	useCaseProblems,
	wireProblems,
} from "./rings/files";
import { importTypeViolations } from "./rings/import-types";
import { importViolations, KERNEL_RULE } from "./rings/imports";
import {
	filesOf,
	hasApplication,
	shapeProblems,
	slicesOf,
	withSubs,
} from "./rings/slices";
import { walk } from "./verticals/source-file";

export type Options = {
	debt: string;
	mechanisms?: Iterable<string>;
};

const DENIED_GLOBALS = ["Bun", "fetch", "process"];

export function biomeProblems(text: string): string[] {
	const expected = [
		"packages/*/src/**/domain/**",
		"packages/*/src/**/application/**",
		...Object.entries(PACKAGE_KERNEL).flatMap(([pkg, verticals]) =>
			verticals.map((vertical) => `packages/${pkg}/src/${vertical}/**`),
		),
	];
	type Override = {
		includes?: string[];
		linter?: {
			rules?: {
				style?: {
					noRestrictedGlobals?: {
						level?: string;
						options?: { deniedGlobals?: Record<string, string> };
					};
				};
			};
		};
	};
	const overrides: Override[] = JSON.parse(text).overrides ?? [];
	const found = overrides.filter(
		(override) => override.linter?.rules?.style?.noRestrictedGlobals,
	);
	const rule = found[0]?.linter?.rules?.style?.noRestrictedGlobals;
	if (found.length !== 1 || !rule) {
		return [
			`biome.json: H4 is one override with style/noRestrictedGlobals. It has ${found.length}.`,
		];
	}
	const problems: string[] = [];
	const denied = Object.keys(rule.options?.deniedGlobals ?? {});
	const lacks = DENIED_GLOBALS.filter((name) => !denied.includes(name));
	if (rule.level !== "error" || lacks.length) {
		problems.push(
			`biome.json: the override with noRestrictedGlobals has the level "error" and denies ${DENIED_GLOBALS.join(", ")} (H4).`,
		);
	}
	const includes = found[0]?.includes ?? [];
	const missing = expected.filter((glob) => !includes.includes(glob));
	const extra = includes.filter((glob) => !expected.includes(glob));
	if (missing.length || extra.length) {
		problems.push(
			`biome.json: the override with noRestrictedGlobals names the domain/ and application/ folders and the kernel of each package (PACKAGE_KERNEL of .dependency-cruiser.mjs).${missing.length ? ` It lacks ${missing.map((glob) => `"${glob}"`).join(", ")}.` : ""}${extra.length ? ` Remove ${extra.map((glob) => `"${glob}"`).join(", ")}.` : ""}`,
		);
	}
	return problems;
}

const KERNEL_LINE = /^kernel\s+(\S+)$/;

export async function checkRings(
	root: string,
	options: Options,
): Promise<string[]> {
	const lines = debtOf(options.debt);
	const listed = lines.filter((line) => !KERNEL_LINE.test(line));
	const kernelListed = lines.flatMap(
		(line) => KERNEL_LINE.exec(line)?.[1] ?? [],
	);
	const mechanisms = new Set(options.mechanisms ?? []);
	const slices = slicesOf(root);
	const keyOf = (slice: { pkg: string; path: string }) =>
		`${slice.pkg}/${slice.path}`;

	const found = await importViolations(root, mechanisms);
	const { problems } = found;
	const all = [...found.violations, ...importTypeViolations(root)];
	const violations = all.filter((v) => v.rule !== KERNEL_RULE);

	const impure = all.filter((v) => v.rule === KERNEL_RULE);
	for (const violation of impure) {
		if (!kernelListed.includes(violation.file))
			problems.push(violation.message);
	}
	for (const [index, file] of kernelListed.entries()) {
		if (kernelListed.indexOf(file) !== index) {
			problems.push(
				`scripts/hexagon-debt.txt: kernel ${file} is listed twice.`,
			);
		} else if (!impure.some((violation) => violation.file === file)) {
			problems.push(
				`scripts/hexagon-debt.txt: kernel ${file} ${existsSync(join(root, file)) ? "is pure now" : "is not a file"}. Remove it.`,
			);
		}
	}

	const twinReaders = twinReadersOf(slices.flatMap(filesOf));
	for (const slice of slices) {
		const key = keyOf(slice);
		if (mechanisms.has(key)) continue;
		const parts = withSubs(slice);
		const offences = parts.flatMap((part) => decisionOffences(root, part));
		const own = [
			...shapeProblems(root, slice),
			...parts.flatMap((part) => [
				...wireProblems(root, part),
				...useCaseProblems(root, part),
				...portProblems(root, part, VERTICALS, twinReaders),
			]),
			...offences,
			...violations.filter((v) => v.vertical === key).map((v) => v.message),
		];
		if (!listed.includes(key)) problems.push(...own);
		else if (!own.length && hasApplication(slice)) {
			problems.push(`scripts/hexagon-debt.txt: ${key} is in shape. Remove it.`);
		}
	}

	problems.push(
		...databaseTwins(
			root,
			slices.flatMap(withSubs).flatMap(databasePortsOf),
			SERVER_PACKAGES.flatMap((pkg) => {
				const files: string[] = [];
				for (const dir of ["src", "test"])
					walk(join(root, "packages", pkg, dir), files);
				return files;
			}),
		),
	);

	const verticals = new Set(slices.map(keyOf));
	for (const [index, line] of listed.entries()) {
		if (listed.indexOf(line) !== index) {
			problems.push(`scripts/hexagon-debt.txt: ${line} is listed twice.`);
		} else if (!verticals.has(line)) {
			problems.push(
				`scripts/hexagon-debt.txt: ${line} is not a vertical of a server package. Remove it.`,
			);
		} else if (mechanisms.has(line)) {
			problems.push(
				`scripts/hexagon-debt.txt: ${line} is a mechanism (scripts/capabilities.ts). The ring rules do not cover it. Remove it.`,
			);
		}
	}

	return problems;
}

export function mechanismsOf(
	map: Record<string, Record<string, string>> = VERTICALS,
): string[] {
	return SERVER_PACKAGES.flatMap((pkg) =>
		Object.entries(map[`packages/${pkg}`] ?? {})
			.filter(([, place]) => place === MECHANISM)
			.map(([vertical]) => `${pkg}/${vertical}`),
	);
}

if (import.meta.main) {
	const started = performance.now();
	const root = join(import.meta.dir, "..");
	const debt = readFileSync(join(import.meta.dir, "hexagon-debt.txt"), "utf8");
	const mechanisms = mechanismsOf();
	const problems = [
		...biomeProblems(readFileSync(join(root, "biome.json"), "utf8")),
		...(await checkRings(root, { debt, mechanisms })),
	];
	if (problems.length) {
		console.error("Ring check failed (scripts/check-rings.ts):\n");
		for (const problem of problems) console.error(`- ${problem}`);
		console.error(
			"\nA vertical that is not in shape yet is on scripts/hexagon-debt.txt. That list only gets shorter: a new slice starts in shape.",
		);
		process.exit(1);
	}
	const ms = Math.round(performance.now() - started);
	const verticals = slicesOf(root).length;
	const waiting = debtOf(debt).filter((line) => !KERNEL_LINE.test(line)).length;
	console.log(
		`Ring check passed: ${verticals} verticals of the server packages, ${verticals - waiting - mechanisms.length} in shape, ${waiting} on the debt list, ${mechanisms.length} mechanisms (${ms} ms).`,
	);
}
