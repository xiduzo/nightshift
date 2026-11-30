import {
	type OtherVersion,
	otherVersion,
	PROTOCOL_VERSION,
} from "@nightshift/refusal";
import { z } from "zod";

export const VERSION_HEADER = "x-nightshift-version";

export function deviceVersionOf(headers: Headers): number | null {
	return numberOf(headers.get(VERSION_HEADER));
}

export const HOST_HEADER = "x-nightshift-host";

export function askedHostOf(headers: Headers): string | null {
	return headers.get(HOST_HEADER);
}

function numberOf(value: string | null): number | null {
	return value !== null && /^\d{1,9}$/.test(value) ? Number(value) : null;
}

export const versionRefusalSchema = z.object({
	device: z.enum(["older", "newer"]),
	hostId: z.string(),
});

export function hostVersionOf(
	data: unknown,
): { hostId: string; host: OtherVersion } | null {
	const refusal = versionRefusalSchema.safeParse(data);
	if (!refusal.success) return null;
	const { device, hostId } = refusal.data;
	return { hostId, host: device === "older" ? "newer" : "older" };
}

const saidSchema = z.object({
	host: z.object({ id: z.string() }),
	version: z.unknown().optional(),
});

export function helloSaidBy(
	answer: unknown,
): { hostId: string; host: OtherVersion | null } | null {
	const said = saidSchema.safeParse(answer);
	if (!said.success) return null;
	return { hostId: said.data.host.id, host: otherVersion(said.data.version) };
}

export function documentToken(key: string): string {
	return `${key}@${PROTOCOL_VERSION}`;
}

export function keyOfDocumentToken(token: string): string | null {
	const at = token.lastIndexOf("@");
	const version = numberOf(at < 0 ? null : token.slice(at + 1));
	return otherVersion(version) === null ? token.slice(0, at) : null;
}
