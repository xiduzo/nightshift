import type { SecretUse } from "../../../contract";
import type { noteSecretUse } from "./note-secret-use";
import type { resolveSecrets } from "./resolve-secrets";

export type ReadSecretPorts = {
	resolve: ReturnType<typeof resolveSecrets>;
	noteUse: ReturnType<typeof noteSecretUse>;
};

export type ReadSecret = { name: string; use?: SecretUse };

export const readSecret =
	(ports: ReadSecretPorts) =>
	async ({ name, use }: ReadSecret): Promise<string | undefined> => {
		const value = (await ports.resolve({ names: [name], use })).vars[name];
		if (value !== undefined) ports.noteUse([name]);
		return value;
	};
