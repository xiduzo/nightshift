import {
	type ApiClient,
	type ApiQueryUtils,
	createApiClient,
	createQueryUtils,
} from "@nightshift/client";

import {
	createHostAuthClient,
	type HostAuthClient,
	hostTransport,
	loadHostAddress,
} from "@/shared/api";

export type Host = {
	address: string;
	auth: HostAuthClient;
	client: ApiClient;
	orpc: ApiQueryUtils;
};

const hosts = new Map<string, Host>();

export function hostAt(address: string): Host {
	const known = hosts.get(address);
	if (known) return known;
	const auth = createHostAuthClient(address);
	const client = createApiClient(hostTransport(address, auth));
	const host = { address, auth, client, orpc: createQueryUtils(client) };
	hosts.set(address, host);
	return host;
}

export function hostLabel(address: string): string {
	return address.replace(/^https:\/\//, "");
}

export async function savedHost(): Promise<Host | null> {
	const address = await loadHostAddress().catch(() => null);
	return address ? hostAt(address) : null;
}
