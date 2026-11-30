import type { SecretUse } from "../../../contract";
import {
	type KnownSecrets,
	listPersonalNames,
	type PersonalSecrets,
	type ProjectSecrets,
	type Reach,
	reachProjects,
	type SecretFacts,
	type SecretReferences,
	secretScopes,
} from "../../scopes";
import type { resolveSecrets } from "./resolve-secrets";

export type ListSecretValuesPorts = {
	facts: Pick<SecretFacts, "saved">;
	references: SecretReferences;
	personal: Reach<Pick<PersonalSecrets, "list">>;
	projects: Reach<Pick<ProjectSecrets, "values">>;
	known: KnownSecrets;
	host: () => boolean;
	resolve: ReturnType<typeof resolveSecrets>;
};

export type ListSecretValues = { use?: SecretUse };

export const listSecretValues =
	(ports: ListSecretValuesPorts) =>
	async ({ use = {} }: ListSecretValues): Promise<string[]> => {
		const names = new Set(ports.facts.saved().keys());
		for (const name of ports.references.usedBy().keys()) names.add(name);
		const scopes = secretScopes(use, { host: ports.host() });
		if (scopes.personal === "read") {
			for (const { name } of (await listPersonalNames(ports)) ?? []) {
				names.add(name);
			}
		}
		const { run: _run, ...wider } = use;
		const { vars } = await ports.resolve({ names, use: wider });
		const values = [...names].flatMap((name) =>
			vars[name] ? [vars[name]] : [],
		);
		if (scopes.shared && ports.projects !== undefined) {
			try {
				values.push(
					...Object.values(
						await reachProjects(ports.projects).values(scopes.shared),
					),
				);
			} catch (error) {
				ports.known.warnOnce("read", error, "Project");
			}
		}
		return [...new Set(values)];
	};
