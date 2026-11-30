import { now as timeNow } from "@nightshift/time";
import type { DeviceDocument } from "../../documents";
import { yjsSecretFacts } from "./adapters/out/yjs-secret-facts";
import type {
	ComputerSecrets,
	PersonalSecrets,
	ProjectSecrets,
	SecretFacts,
	SecretReferences,
} from "./application/ports";
import { createKnownSecrets, type KnownSecrets } from "./domain/known-secrets";
import type { Reach } from "./domain/scope-steps";
import type { SecretEnvironment } from "./domain/secret-views";

export type ScopesDeps = {
	document: Pick<DeviceDocument, "facts" | "revision" | "change">;
	env: SecretEnvironment;
	computer: ComputerSecrets;
	references: SecretReferences;
	personal?: () => PersonalSecrets | null;
	projects?: () => ProjectSecrets | null;
	host?: () => boolean;
	now?: () => number;
};

export type Scopes = {
	computer: ComputerSecrets;
	facts: SecretFacts;
	references: SecretReferences;
	personal: Reach<PersonalSecrets>;
	projects: Reach<ProjectSecrets>;
	known: KnownSecrets;
	env: SecretEnvironment;
	host: () => boolean;
	now: () => number;
};

export function wireScopes(deps: ScopesDeps): Scopes {
	return {
		computer: deps.computer,
		facts: yjsSecretFacts(deps.document),
		references: deps.references,
		personal: deps.personal,
		projects: deps.projects,
		known: createKnownSecrets((line, error) => console.warn(line, error)),
		env: deps.env,
		host: deps.host ?? (() => false),
		now: deps.now ?? timeNow,
	};
}
