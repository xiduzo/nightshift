import { Refusal } from "@nightshift/refusal";
import type { AgentErrorKind, AgentEvent } from "../port";
import { toEpochMs } from "./raw-value";

const USAGE_LIMIT_TEXT =
	/usage limit|session limit|weekly limit|hit your (?:\w+ )?limit|limit reached|out of (?:extra )?usage|rate.?limit|\b429\b|too many requests|quota/i;

const NETWORK_TEXT = new RegExp(
	[
		"error connecting to",
		"could not resolve host",
		"no such host",
		"name resolution",
		"network is (?:unreachable|down)",
		"connection (?:refused|reset|timed out|closed|error)",
		"operation timed out",
		"request timed out",
		"i/o timeout",
		"tls handshake",
		"unexpected eof",
		"remote end hung up",
		"socket hang up",
		"fetch failed",
		"unable to connect",
		"socket connection was closed",
		"stream disconnected",
		"error sending request",
		"\\bHTTP 5\\d\\d\\b",
		"\\bapi error\\W{0,3}5\\d\\d\\b",
		"bad gateway",
		"service unavailable",
		"gateway time-?out",
		"overloaded",
		"secondary rate.?limit",
		"\\b(?:ECONNREFUSED|ECONNRESET|ECONNABORTED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|EHOSTUNREACH|EPIPE|ConnectionRefused)\\b",
	].join("|"),
	"i",
);

const SECONDARY_RATE_LIMIT = /secondary rate.?limit/i;

const LEGACY_RESET = /\|(\d{10,13})\s*$/;

export function failureKind(
	text: string,
): "usage-limit" | "network" | undefined {
	if (SECONDARY_RATE_LIMIT.test(text)) return "network";
	if (USAGE_LIMIT_TEXT.test(text)) return "usage-limit";
	if (NETWORK_TEXT.test(text)) return "network";
	return undefined;
}

export function parseLegacyResetAt(text: string): number | undefined {
	const match = LEGACY_RESET.exec(text);
	return match?.[1] === undefined ? undefined : toEpochMs(Number(match[1]));
}

export const PROCESS_EXIT = /^Agent process exited with code \d+/;

const NOT_STARTED = /\bENOENT\b|command not found|No such file or directory/i;

export function thrownText(error: unknown, label: string): string {
	if (error instanceof Error && error.message) return error.message;
	if (typeof error === "string" && error) return error;
	return `${label} session failed`;
}

export function thrownWords(
	error: unknown,
	label: string,
	kind: AgentErrorKind,
): string {
	if (error instanceof Refusal) return error.message;
	console.error(`[agents] the ${label} session failed:`, error);
	if (kind === "usage-limit") return `${label} reached its usage limit.`;
	if (kind === "network") return `${label} lost its connection.`;
	if (error instanceof Error && NOT_STARTED.test(error.message)) {
		return `${label} did not start. Check that it is installed on this computer.`;
	}
	return `${label} stopped with an error. Night Shift saved the details. Try again.`;
}

export function errorEvent(
	kind: AgentErrorKind,
	message: string,
	resetAt?: number,
): AgentEvent {
	return {
		type: "error",
		kind,
		message,
		...(resetAt !== undefined ? { resetAt } : {}),
	};
}
