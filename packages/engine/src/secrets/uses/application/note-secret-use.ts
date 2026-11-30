import type { SecretFacts } from "../../scopes";
import { dueUses } from "../domain/secret-uses";

export type NoteSecretUsePorts = {
	facts: Pick<SecretFacts, "usedAt" | "writeUsed">;
	now: () => number;
};

export const noteSecretUse =
	(ports: NoteSecretUsePorts) =>
	(names: Iterable<string>): void => {
		const next = dueUses(ports.facts.usedAt(), names, ports.now());
		if (next === null) return;
		ports.facts.writeUsed(next).catch(() => {});
	};
