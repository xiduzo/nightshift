import type { SecretSource } from "../../../secrets";
import {
	type ConnectionInput,
	connectionSave,
	type SavedConnection,
	withVariables,
} from "../domain/saved-connection";
import type { ConnectionSecrets, SavedConnections } from "./ports";

export type WriteConnectionPorts = {
	saved: Pick<SavedConnections, "write">;
	secrets: Pick<ConnectionSecrets, "secretSource">;
	now: () => number;
};

export type Connection = SavedConnection & {
	variables: { name: string; source: SecretSource }[];
};

export const writeConnection =
	(ports: WriteConnectionPorts) =>
	async (input: ConnectionInput): Promise<Connection> => {
		const saved = connectionSave(input, ports.now);
		await ports.saved.write(saved.name, {
			description: saved.description,
			server: saved.server,
			updatedAt: saved.updatedAt,
		});
		return withVariables(saved, ports.secrets.secretSource);
	};
