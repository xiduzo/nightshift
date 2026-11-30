import type { PermissionMode } from "../../port";

type Action = "allow" | "deny";
type Rule = Action | Record<string, Action>;

const PERMISSIONS = [
	"read",
	"edit",
	"glob",
	"grep",
	"list",
	"bash",
	"task",
	"external_directory",
	"todowrite",
	"todoread",
	"question",
	"webfetch",
	"websearch",
	"codesearch",
	"lsp",
	"doom_loop",
	"skill",
] as const;

const READ_ONLY = new Set([
	"read",
	"glob",
	"grep",
	"list",
	"lsp",
	"todowrite",
	"todoread",
	"skill",
]);

export function opencodePermission(
	mode: PermissionMode,
	mcpServerNames: readonly string[] = [],
	clis: readonly string[] = [],
	addDirs: readonly string[] = [],
): Record<string, Rule> {
	const set = (pick: (name: string) => Action): Record<string, Action> =>
		Object.fromEntries(PERMISSIONS.map((name) => [name, pick(name)]));
	let rules: Record<string, Action>;
	switch (mode) {
		case "bypassPermissions":
			rules = { "*": "allow", ...set(() => "allow") };
			break;
		case "auto":
			rules = {
				"*": "allow",
				...set((name) =>
					name === "external_directory" || name === "doom_loop"
						? "deny"
						: "allow",
				),
			};
			break;
		case "acceptEdits":
			rules = {
				"*": "allow",
				...set((name) =>
					[
						"bash",
						"webfetch",
						"websearch",
						"codesearch",
						"external_directory",
						"doom_loop",
					].includes(name)
						? "deny"
						: "allow",
				),
			};
			break;
		default:
			rules = {
				"*": "deny",
				...set((name) => (READ_ONLY.has(name) ? "allow" : "deny")),
			};
	}
	rules.question = "deny";
	rules["tanstack_*"] = "allow";
	for (const name of mcpServerNames) rules[`${name}_*`] = "allow";
	const withDirs = outsideDirs(rules, addDirs);
	if (rules.bash === "allow" || mode === "plan" || clis.length === 0) {
		return withDirs;
	}
	const bash: Record<string, Action> = { "*": "deny" };
	for (const name of clis) {
		bash[name] = "allow";
		bash[`${name} *`] = "allow";
	}
	return { ...withDirs, bash };
}

function outsideDirs(
	rules: Record<string, Action>,
	addDirs: readonly string[],
): Record<string, Rule> {
	const base = rules.external_directory ?? "deny";
	if (base === "allow" || addDirs.length === 0) return rules;
	const external: Record<string, Action> = { "*": base };
	for (const dir of addDirs) {
		external[dir] = "allow";
		external[`${dir}/*`] = "allow";
	}
	return { ...rules, external_directory: external };
}

export function adapterPermissionMode(
	mode: PermissionMode,
): "default" | "acceptEdits" | "bypassPermissions" {
	if (mode === "auto" || mode === "bypassPermissions") {
		return "bypassPermissions";
	}
	return mode === "acceptEdits" ? "acceptEdits" : "default";
}
