import { expoClient } from "@better-auth/expo/client";
import { now } from "@nightshift/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { type KeptSession, keptSessionFrom } from "./kept-session";
import { keptStore } from "./kept-store";

const SCHEME = "nightshift";

function storagePrefixOf(address: string): string {
	return `${SCHEME}_${address.replace(/[^A-Za-z0-9]/g, "_")}`;
}

function keptSessionKey(address: string): string {
	return `${storagePrefixOf(address)}_session_data`;
}

export async function readKeptSession(
	address: string,
): Promise<KeptSession | null> {
	const raw = await keptStore
		.getItemAsync(keptSessionKey(address))
		.catch(() => null);
	return keptSessionFrom(raw, now());
}

export function forgetKeptSession(address: string): Promise<void> {
	return keptStore
		.deleteItemAsync(keptSessionKey(address))
		.catch(() => undefined);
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
