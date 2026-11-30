import { isIPv6 } from "node:net";
import { Refusal } from "@nightshift/refusal";

export type Reach = "this-computer" | "network";

export function reachFor(settings: {
	host: boolean;
	hostAddresses: readonly string[];
}): Reach {
	return settings.host &&
		settings.hostAddresses.some((a) => a.startsWith("https://"))
		? "network"
		: "this-computer";
}

export const LISTEN_HOSTNAME: Record<Reach, string> = {
	"this-computer": "127.0.0.1",
	network: "0.0.0.0",
};

export type Listen = string & { readonly listen: unique symbol };

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i;

function isHostName(text: string): boolean {
	const name = text.endsWith(".") ? text.slice(0, -1) : text;
	return (
		name.length <= 253 && name.split(".").every((label) => LABEL.test(label))
	);
}

function isIPv6Address(text: string): boolean {
	const bare =
		text.startsWith("[") && text.endsWith("]") ? text.slice(1, -1) : text;
	return isIPv6(bare);
}

export function parseListen(text: string | null | undefined): Listen | null {
	const value = text?.trim() ?? "";
	if (value === "") return null;
	if (isIPv6Address(value) || isHostName(value)) {
		return value as Listen;
	}
	throw new Refusal(
		"invalid",
		`${value} is not an address to listen on. Use an IP address or a host name, for example 127.0.0.1.`,
	);
}

export function listenHostname(reach: Reach, listen: Listen | null): string {
	if (reach === "this-computer") return LISTEN_HOSTNAME[reach];
	return listen ?? LISTEN_HOSTNAME.network;
}
