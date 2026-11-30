import { PROJECT_NOT_FOUND } from "@nightshift/engine/projects";
import { Refusal } from "@nightshift/refusal";
import type { z } from "zod";

import { protectedProcedure } from "../procedures";

export type ProjectAt = { spaceId: string; projectId: string };

export async function projectIn(
	context: {
		spaceId: string;
		space: { listProjects(): Promise<{ id: string }[]> };
	},
	projectId: string,
): Promise<ProjectAt> {
	const projects = await context.space.listProjects();
	if (!projects.some((project) => project.id === projectId)) {
		throw new Refusal("not-found", PROJECT_NOT_FOUND);
	}
	return { spaceId: context.spaceId, projectId };
}

export function projectProcedure<
	TInput extends z.ZodType<{ projectId: string }>,
>(input: TInput, base: typeof protectedProcedure = protectedProcedure) {
	return base
		.input(input)
		.use(async ({ context, next }, { projectId }) =>
			next({ context: { project: await projectIn(context, projectId) } }),
		);
}
