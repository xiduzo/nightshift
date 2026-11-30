import type { SecretUse } from "../../../contract";
import type { notRead, SecretSource } from "../../../secrets";
import type {
	ConnectionEntry,
	SavedConnection,
} from "../domain/saved-connection";

export type SavedConnections = {
	read(): ReadonlyMap<string, SavedConnection>;
	write(name: string, entry: ConnectionEntry): Promise<void>;
	remove(name: string): Promise<void>;
};

/** @filledBy engine/secrets */
export type ConnectionSecrets = {
	resolveSecrets(request: {
		names: Iterable<string>;
		use?: SecretUse;
	}): Promise<Parameters<typeof notRead>[0]>;
	noteSecretUse(names: Iterable<string>): void;
	secretSource(name: string): SecretSource;
};
