import { expoClient } from "@better-auth/expo/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { keptStore } from "./kept-store";

const SCHEME = "nightshift";

function storagePrefixOf(address: string): string {
	return `${SCHEME}_${address.replace(/[^A-Za-z0-9]/g, "_")}`;
}

export function createHostAuthClient(address: string) {
	return createAuthClient({
		baseURL: address,
		plugins: [
			expoClient({
				scheme: SCHEME,
				storagePrefix: storagePrefixOf(address),
				storage: keptStore,
			}),
			twoFactorClient(),
		],
	});
}

export type HostAuthClient = ReturnType<typeof createHostAuthClient>;
