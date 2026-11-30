import {
	type AccessRefusal,
	type Permissions,
	ROLE_REFUSAL,
	spaceAccess,
} from "@nightshift/auth";
import { HostUnreachableError, type PersonActor } from "@nightshift/engine";
import {
	FAILURE_MESSAGE,
	Refusal,
	type RefusalKind,
} from "@nightshift/refusal";
import { ORPCError, os } from "@orpc/server";

import type { Context } from "./context";

export const o = os.$context<Context>();

const readableErrors = o.middleware(async ({ next, path }) => {
	try {
		return await next();
	} catch (error) {
		throw readable(error, path);
	}
});

const HOST_UNREACHABLE_CODE = "HOST_UNREACHABLE";

const REFUSAL_CODES: Record<RefusalKind, string> = {
	invalid: "BAD_REQUEST",
	"signed-out": "UNAUTHORIZED",
	forbidden: "FORBIDDEN",
	"not-found": "NOT_FOUND",
	conflict: "CONFLICT",
	unavailable: "SERVICE_UNAVAILABLE",
};

export function readable(
	error: unknown,
	path: readonly string[],
): ORPCError<string, unknown> {
	if (error instanceof ORPCError) return error;
	if (error instanceof HostUnreachableError) {
		return new ORPCError(HOST_UNREACHABLE_CODE, {
			status: 503,
			message: error.message,
			cause: error,
		});
	}
	if (error instanceof Refusal) {
		return new ORPCError(REFUSAL_CODES[error.kind], {
			message: error.message,
			cause: error,
		});
	}
	console.error(`[api] ${path.join(".") || "a procedure"} failed:`, error);
	return new ORPCError("INTERNAL_SERVER_ERROR", {
		message: FAILURE_MESSAGE,
		cause: error,
	});
}

export function streamed<
	TArgs extends { signal?: AbortSignal; path: readonly string[] },
	TItem,
>(
	body: (args: TArgs & { signal: AbortSignal }) => AsyncIterable<TItem>,
): (args: TArgs) => AsyncGenerator<TItem, void, undefined> {
	return async function* (args) {
		const controller = untilGone(args.signal);
		try {
			yield* body({ ...args, signal: controller.signal });
		} catch (error) {
			throw readable(error, args.path);
		} finally {
			controller.abort();
		}
	};
}

export function openedStream<
	TArgs extends { signal?: AbortSignal; path: readonly string[] },
	TItem,
>(
	open: (
		args: TArgs & { signal: AbortSignal },
	) => Promise<AsyncIterable<TItem>>,
): (args: TArgs) => Promise<AsyncGenerator<TItem, void, undefined>> {
	return async (args) => {
		const controller = untilGone(args.signal);
		const items = await open({ ...args, signal: controller.signal }).catch(
			(error: unknown) => {
				controller.abort();
				throw error;
			},
		);
		return (async function* () {
			try {
				yield* items;
			} catch (error) {
				throw readable(error, args.path);
			} finally {
				controller.abort();
			}
		})();
	};
}

function untilGone(signal: AbortSignal | undefined): AbortController {
	const controller = new AbortController();
	signal?.addEventListener("abort", () => controller.abort(), { once: true });
	return controller;
}

export const publicProcedure = o.use(readableErrors);

export function refusalError(
	refusal: AccessRefusal,
): ORPCError<string, unknown> {
	return new ORPCError(refusal.code, {
		status: refusal.status,
		message: refusal.message,
	});
}

const requireSpace = o.middleware(async ({ context, next }) => {
	const access = spaceAccess(context.access);
	if (!access.allowed) throw refusalError(access);
	const actor: PersonActor = {
		personId: access.session.user.id,
		door: "session",
	};
	return next({
		context: {
			session: access.session,
			spaceId: access.spaceId,
			actor,
			space: context.engine.space(access.spaceId, actor),
		},
	});
});

export const protectedProcedure = publicProcedure.use(requireSpace);

export function permitted(permissions: Permissions) {
	return protectedProcedure.use(async ({ context, next }) => {
		if (!(await context.access.can(permissions))) {
			throw refusalError(ROLE_REFUSAL);
		}
		return next();
	});
}

export function ownsThisComputer(
	context: Pick<Context, "access" | "daemon">,
): boolean {
	return context.access.session?.user.id === context.daemon.device.ownerId;
}

export const ownerOnly = o.middleware(async ({ context, next }) => {
	if (!ownsThisComputer(context)) {
		throw new ORPCError("FORBIDDEN", {
			message: "Only the owner of this computer can see or change this.",
		});
	}
	return next();
});

export const ownerProcedure = protectedProcedure.use(ownerOnly);
