import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";

import {
	cruise,
	type ICruiseResult,
	type IForbiddenRuleType,
	type IViolation,
} from "dependency-cruiser";

import ringRules, {
	PACKAGE_KERNEL,
	SERVER_PACKAGES,
} from "../../.dependency-cruiser.mjs";
import { aliases } from "../verticals/resolve";

export type RingViolation = {
	rule: string;
	vertical: string;
	file: string;
	message: string;
};

export const KERNEL_RULE = "kernel-outside-world";

const MECHANISM_VALUE = "h2-mechanism-value";

function verticalOf(path: string): string | undefined {
	const match = /^packages\/([^/]+)\/src\/([^/]+)\//.exec(path);
	return match ? `${match[1]}/${match[2]}` : undefined;
}

function mechanismRules(mechanisms: Iterable<string>): IForbiddenRuleType[] {
	const byPackage = new Map<string, string[]>();
	for (const mechanism of mechanisms) {
		const [pkg, vertical] = mechanism.split("/") as [string, string];
		if (PACKAGE_KERNEL[pkg]?.includes(vertical)) continue;
		byPackage.set(pkg, [...(byPackage.get(pkg) ?? []), vertical]);
	}
	return [...byPackage].map(([pkg, verticals]) => ({
		name: `${MECHANISM_VALUE}-${pkg}`,
		severity: "error",
		comment:
			"application/ imports only types from a mechanism that is not kernel (import type). What a mechanism does comes in through a port (H2).",
		from: { path: `^packages/${pkg}/src/(.+?)/application/` },
		to: {
			path: `^packages/${pkg}/src/(?:${verticals.join("|")})/`,
			dependencyTypesNot: ["type-only"],
		},
	}));
}

export async function importViolations(
	root: string,
	mechanisms: Iterable<string> = [],
): Promise<{ violations: RingViolation[]; problems: string[] }> {
	const base = realpathSync(root);
	const problems: string[] = [];
	const sources: string[] = [];
	for (const pkg of SERVER_PACKAGES) {
		const workspace = join(base, "packages", pkg);
		if (!existsSync(join(workspace, "src"))) continue;
		sources.push(`packages/${pkg}/src`);
		if (aliases(workspace).length) {
			problems.push(
				`packages/${pkg}/tsconfig.json: a server package has no path aliases. The ring check does not read them. Use relative imports, or add the alias to enhancedResolveOptions in .dependency-cruiser.mjs.`,
			);
		}
	}
	if (!sources.length) return { violations: [], problems };

	const forbidden = [
		...(ringRules.forbidden ?? []),
		...mechanismRules(mechanisms),
	];
	const result = await cruise(sources, {
		...ringRules.options,
		baseDir: base,
		ruleSet: { forbidden },
		validate: true,
	});
	const { summary } = result.output as ICruiseResult;

	const words = new Map(
		forbidden.map((rule) => [rule.name, rule.comment ?? ""]),
	);
	const key = (v: IViolation) => `${v.from}\0${v.to}`;
	const outside = new Set(
		summary.violations
			.filter((v) => v.rule.name === "h3-outside-world")
			.map(key),
	);
	const violations: RingViolation[] = [];
	for (const violation of summary.violations) {
		const rule = violation.rule.name;
		if (!words.has(rule)) continue;
		if (rule !== "h3-outside-world" && outside.has(key(violation))) continue;
		const vertical = verticalOf(
			rule.startsWith("h5-") ? violation.to : violation.from,
		);
		if (!vertical) continue;
		const imported = violation.unresolvedTo ?? violation.to;
		const target =
			violation.to === imported || !violation.to.startsWith("packages/")
				? ""
				: ` (${violation.to})`;
		violations.push({
			rule,
			vertical,
			file: violation.from,
			message: `${violation.from}: imports "${imported}"${target}. ${words.get(rule)}`,
		});
	}
	violations.sort((a, b) =>
		a.message < b.message ? -1 : a.message > b.message ? 1 : 0,
	);
	return { violations, problems };
}
