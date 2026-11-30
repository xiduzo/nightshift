import { join } from "node:path";
import { type KeyStoreKind, type ValueStore, valueStore } from "./keychain";

const SECRETS_SERVICE = "nightshift";

export function secretStore(options: {
	dataDir: string;
	prefer?: KeyStoreKind;
}): Promise<ValueStore> {
	return valueStore({
		service: SECRETS_SERVICE,
		dir: join(options.dataDir, "secrets"),
		prefer: options.prefer,
	});
}
