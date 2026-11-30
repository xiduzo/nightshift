import { z } from "zod";
import { isLoopbackHost } from "../../../contract";

export const hostAddressSchema = z
	.string()
	.trim()
	.refine(isHostAddress, {
		message: "Use an https:// address, for example https://studio.example.com.",
	})
	.transform((value) => new URL(value).origin);

export function isHostAddress(value: string): boolean {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.protocol === "https:") return true;
	return url.protocol === "http:" && isLoopbackHost(url.hostname);
}

export function isHttpAddress(value: string): boolean {
	try {
		const { protocol } = new URL(value);
		return protocol === "http:" || protocol === "https:";
	} catch {
		return false;
	}
}

export function reachesPrivateNetwork(settings: {
	host: boolean;
	webRequestsPrivateNetwork: boolean;
}): boolean {
	return !settings.host || settings.webRequestsPrivateNetwork;
}
