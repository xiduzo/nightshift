import { hostVersionWords } from "@nightshift/refusal";
import { ORPCError } from "@orpc/client";

export const SIGN_IN_REQUIRED = "UNAUTHORIZED";

export function isSignInRequired(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === SIGN_IN_REQUIRED
	);
}

export const TWO_FACTOR_REQUIRED = "TWO_FACTOR_REQUIRED";

export function isTwoFactorRequired(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === TWO_FACTOR_REQUIRED
	);
}

export const HOST_UNREACHABLE = "HOST_UNREACHABLE";

export function isHostUnreachable(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === HOST_UNREACHABLE
	);
}

export function answeredByNightShift(error: unknown): boolean {
	return error instanceof ORPCError;
}

export const HOST_OUTDATED = hostVersionWords("older");

export function isMissingOnHost(error: unknown): boolean {
	if (!(error instanceof ORPCError)) return false;
	if (error.defined || error.status !== 404) return false;
	const data: unknown = error.data;
	return (
		typeof data === "object" &&
		data !== null &&
		(data as { status?: unknown }).status === 404
	);
}
