import { type Permissions, ROLE_REFUSAL, RoleRefusal } from "@nightshift/auth";
import { SpaceNotFound } from "@nightshift/engine";
import { ORPCError } from "@orpc/server";
import { z } from "zod";

import type { Context } from "../context";
import { ownsThisComputer, refusalError } from "../procedures";
import { projectProcedure } from "../projects";

export function rightsOf(context: Pick<Context, "access" | "daemon">) {
	return { schedules: ownsThisComputer(context) };
}

export const MAY = {
	save: { flow: ["save"] },
	remove: { flow: ["remove"] },
	changeKnowledge: { run: ["start"] },
} satisfies Record<string, Permissions>;

function knowledgeRefusal(error: unknown): unknown {
	if (error instanceof RoleRefusal) return refusalError(ROLE_REFUSAL);
	if (error instanceof SpaceNotFound) {
		return new ORPCError("NOT_FOUND", { message: error.message, cause: error });
	}
	return error;
}

export function knowledgeProcedure<
	TInput extends z.ZodType<{ projectId: string }>,
>(input: TInput) {
	return projectProcedure(input).use(async ({ next }) => {
		try {
			return await next();
		} catch (error) {
			throw knowledgeRefusal(error);
		}
	});
}

export const agentSchema = z.boolean().optional();

export const projectInput = z.object({ projectId: z.string() });
