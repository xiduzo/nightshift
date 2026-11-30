import {
	type AccessRefusal,
	type Permissions,
	type RequestAccess,
	ROLE_REFUSAL,
	RoleRefusal,
	type SpaceAccess,
	spaceAccess,
} from "@nightshift/auth";
import {
	type Engine,
	type PersonActor,
	RunNotFound,
	type SpaceEngine,
} from "@nightshift/engine";
import type { z } from "zod";

import { protectedProcedure } from "../procedures";

export const runRefusals = {
	NOT_FOUND: { status: 404, message: "This run is not in one of your Spaces." },
	FORBIDDEN: { status: ROLE_REFUSAL.status, message: ROLE_REFUSAL.message },
} as const;

const RUN_NOT_FOUND: AccessRefusal = {
	allowed: false,
	code: "NOT_FOUND",
	...runRefusals.NOT_FOUND,
};

export async function runAccess(
	deps: { access: RequestAccess; engine: Pick<Engine, "runs"> },
	runId: string,
	permissions?: Permissions,
): Promise<SpaceAccess> {
	const access = spaceAccess(deps.access);
	if (!access.allowed) return access;
	try {
		const { run } = await deps.engine.runs.open(
			{ personId: access.session.user.id, door: "session" },
			{ runId, ...(permissions ? { need: permissions } : {}) },
		);
		return { ...access, spaceId: run.spaceId };
	} catch (error) {
		if (error instanceof RunNotFound) return RUN_NOT_FOUND;
		if (error instanceof RoleRefusal) return ROLE_REFUSAL;
		throw error;
	}
}

export function runProcedure<TInput extends z.ZodType<{ runId: string }>>(
	input: TInput,
) {
	return protectedProcedure
		.errors(runRefusals)
		.input(input)
		.use(async ({ next, errors }) => {
			try {
				return await next();
			} catch (error) {
				if (error instanceof RunNotFound) {
					throw errors.NOT_FOUND({ cause: error });
				}
				if (error instanceof RoleRefusal) {
					throw errors.FORBIDDEN({ cause: error });
				}
				throw error;
			}
		});
}

export async function runSpaceOf(
	context: { engine: Pick<Engine, "runs" | "space">; actor: PersonActor },
	runId: string,
	need?: Permissions,
): Promise<{ spaceId: string; space: SpaceEngine }> {
	const { run } = await context.engine.runs.open(context.actor, {
		runId,
		...(need ? { need } : {}),
	});
	return {
		spaceId: run.spaceId,
		space: context.engine.space(run.spaceId, context.actor),
	};
}
