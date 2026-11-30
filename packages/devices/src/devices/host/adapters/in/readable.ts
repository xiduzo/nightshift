import { HostUnreachableError } from "@nightshift/engine";
import { FAILURE_MESSAGE, Refusal } from "@nightshift/refusal";
import { ORPCError } from "@orpc/server";
import { codeOfRefusal } from "../../../../contract";

export function readable(
	error: unknown,
	path: readonly string[],
): ORPCError<string, unknown> {
	if (error instanceof ORPCError) return error;
	if (error instanceof HostUnreachableError) {
		return new ORPCError("HOST_UNREACHABLE", {
			status: 503,
			message: error.message,
			cause: error,
		});
	}
	if (error instanceof Refusal) {
		return new ORPCError("BAD_REQUEST", {
			message: error.message,
			data: { kind: error.kind, ...codeOf(error) },
			cause: error,
		});
	}
	console.error(`[host] ${path.join(".")} failed:`, error);
	return new ORPCError("INTERNAL_SERVER_ERROR", {
		message: FAILURE_MESSAGE,
		cause: error,
	});
}

function codeOf(error: Refusal) {
	const code = codeOfRefusal(error);
	return code ? { code } : {};
}
