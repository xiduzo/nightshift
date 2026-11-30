import { z } from "zod";

export type SecretSource = "personal" | "keychain" | "env" | "missing";

export type SecretScope = "computer" | "personal";

export type ProjectSecretName = {
	name: string;
	setAt: number;
	setBy: { id: string; name: string } | null;
};

export type SecretView = {
	name: string;
	scope: SecretScope;
	saved: boolean;
	inEnv: boolean;
	usedBy: string[];
	setAt: number | null;
	usedAt: number | null;
};

export type SecretList = {
	secrets: SecretView[];
	personal: "available" | "unavailable";
};

export const savedSecretSchema = z.object({
	name: z.string(),
	setAt: z.number().nullable(),
});

export type SecretEnvironment = Readonly<Record<string, string | undefined>>;

export type SecretFactsNow = {
	personal: readonly { name: string; setAt: number }[] | null;
	usedBy: ReadonlyMap<string, readonly string[]>;
	saved: ReadonlyMap<string, number | null>;
	used: ReadonlyMap<string, number>;
	env: SecretEnvironment;
	named: Iterable<string>;
};

export function secretRows(facts: SecretFactsNow): SecretList {
	const { personal, usedBy, saved, used, env, named } = facts;
	const personalSet = new Map((personal ?? []).map((p) => [p.name, p.setAt]));
	const view = (name: string, scope: SecretScope): SecretView => ({
		name,
		scope,
		saved: scope === "personal" ? true : saved.has(name),
		inEnv: env[name] !== undefined,
		usedBy: [...(usedBy.get(name) ?? [])],
		setAt:
			scope === "personal"
				? (personalSet.get(name) ?? null)
				: (saved.get(name) ?? null),
		usedAt: used.get(name) ?? null,
	});
	const names = new Set([
		...personalSet.keys(),
		...usedBy.keys(),
		...saved.keys(),
		...named,
	]);
	const rows: SecretView[] = [];
	for (const name of [...names].sort()) {
		if (personalSet.has(name)) rows.push(view(name, "personal"));
		if (!personalSet.has(name) || saved.has(name)) {
			rows.push(view(name, "computer"));
		}
	}
	return {
		secrets: rows,
		personal: personal === null ? "unavailable" : "available",
	};
}

export function sourceOf(
	name: string,
	known: {
		personal: ReadonlyMap<string, number>;
		saved: ReadonlyMap<string, number | null>;
		env: SecretEnvironment;
	},
): SecretSource {
	if (known.personal.has(name)) return "personal";
	if (known.saved.has(name)) return "keychain";
	return known.env[name] === undefined ? "missing" : "env";
}
