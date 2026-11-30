import { lookup } from "node:dns/promises";
import { messageOf } from "@nightshift/refusal";
import ipaddr from "ipaddr.js";

const NEVER = new Set([
	"unspecified",
	"broadcast",
	"multicast",
	"linkLocal",
	"reserved",
	"discard",
	"rfc6145",
	"6to4",
	"teredo",
]);

const PRIVATE = new Set([
	"loopback",
	"private",
	"uniqueLocal",
	"carrierGradeNat",
]);

const METADATA = new Set(["fd00:ec2::254", "100.100.100.200"]);

export type AddressRules = {
	privateNetwork: boolean;
	resolve?: (hostname: string) => Promise<string[]>;
};

export function addressProblem(
	address: string,
	rules: Pick<AddressRules, "privateNetwork">,
): "never" | "private" | null {
	if (!ipaddr.isValid(address)) return "never";
	let ip = ipaddr.parse(address);
	if (METADATA.has(ip.toNormalizedString()) || METADATA.has(ip.toString())) {
		return "never";
	}
	if (ip.kind() === "ipv6") {
		const v6 = ip as ipaddr.IPv6;
		if (v6.isIPv4MappedAddress()) ip = v6.toIPv4Address();
		else if (v6.range() === "rfc6052") {
			const bytes = v6.toByteArray().slice(12);
			ip = new ipaddr.IPv4(bytes);
		}
		if (METADATA.has(ip.toString())) return "never";
	}
	const range = ip.range();
	if (NEVER.has(range)) return "never";
	if (PRIVATE.has(range)) return rules.privateNetwork ? null : "private";
	return null;
}

function bareHost(hostname: string): string {
	return hostname.startsWith("[") && hostname.endsWith("]")
		? hostname.slice(1, -1)
		: hostname;
}

async function systemResolve(hostname: string): Promise<string[]> {
	const found = await lookup(hostname, { all: true, verbatim: true });
	return found.map((entry) => entry.address);
}

export type HostCheck =
	| { kind: "ok" }
	| { kind: "blocked"; why: "never" | "private" }
	| { kind: "unresolved"; message: string };

export async function checkHost(
	url: URL,
	rules: AddressRules,
): Promise<HostCheck> {
	const host = bareHost(url.hostname);
	let addresses: string[];
	if (ipaddr.isValid(host)) addresses = [host];
	else {
		try {
			addresses = await (rules.resolve ?? systemResolve)(host);
		} catch (error) {
			return {
				kind: "unresolved",
				message: messageOf(error),
			};
		}
		if (addresses.length === 0) {
			return { kind: "unresolved", message: "the name has no address" };
		}
	}
	for (const address of addresses) {
		const why = addressProblem(address, rules);
		if (why !== null) return { kind: "blocked", why };
	}
	return { kind: "ok" };
}
