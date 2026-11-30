import { isLoopbackHost } from "@nightshift/engine";

export const DEV_STAYS_LOCAL =
	"A development install connects only to a Host on this computer. To connect to this Host, set NIGHTSHIFT_DEV_LINK_HOST=true.";

export function isLocalAddress(address: string): boolean {
	try {
		return isLoopbackHost(new URL(address).hostname);
	} catch {
		return false;
	}
}

export function isLocalHost(addresses: readonly string[]): boolean {
	return addresses.length > 0 && addresses.every(isLocalAddress);
}
