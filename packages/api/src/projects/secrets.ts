import type { Permissions } from "@nightshift/auth";
import { secretNameSchema } from "@nightshift/flows";
import { z } from "zod";
import { output } from "../output";
import { ownerOnly, permitted, protectedProcedure } from "../procedures";
import { secretScopeSchema } from "../settings";
import { projectProcedure } from "./project-space";
import { projectSecretListSchema } from "./schemas";

const projectInput = z.object({ projectId: z.string() });

const SAVING = { flow: ["save"] } satisfies Permissions;

const ownerSaving = permitted(SAVING).use(ownerOnly);

function listed<T>(secrets: T[] | null, canChange: boolean) {
	return secrets === null
		? { secrets: [], available: false, canChange }
		: { secrets, available: true, canChange };
}

export const projectSecrets = {
	secrets: projectProcedure(projectInput)
		.route({
			summary:
				"Lists the secrets of a project, with who set each, when, and the flows that use it.",
		})
		.output(output(projectSecretListSchema))
		.handler(async ({ context }) =>
			listed(
				await context.configUse.sharedSecrets(
					{ spaceId: context.spaceId, actor: context.actor },
					{ projectId: context.project.projectId },
				),
				await context.access.can(SAVING),
			),
		),
	setSecret: projectProcedure(
		projectInput.extend({ name: secretNameSchema, value: z.string().min(1) }),
		permitted(SAVING),
	)
		.route({
			summary:
				"Saves a secret of a project, or replaces its value. The value never comes back.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.deviceConfig.saveProjectSecret(context.actor, {
				project: context.project,
				name: input.name,
				value: input.value,
			}),
		),
	removeSecret: projectProcedure(
		projectInput.extend({ name: secretNameSchema }),
		permitted(SAVING),
	)
		.route({ summary: "Removes a secret of a project." })
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.deviceConfig.removeProjectSecret(context.actor, {
				project: context.project,
				name: input.name,
			}),
		),
	moveSecretOut: projectProcedure(
		projectInput.extend({ name: secretNameSchema, to: secretScopeSchema }),
		ownerSaving,
	)
		.route({
			summary:
				"Moves a secret of a project to this computer, or to its owner's Personal secrets.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.deviceConfig.moveSecretFromProject(context.actor, {
				project: context.project,
				name: input.name,
				to: input.to,
			}),
		),
	moveSecretIn: projectProcedure(
		projectInput.extend({ name: secretNameSchema, from: secretScopeSchema }),
		ownerSaving,
	)
		.route({
			summary:
				"Moves a secret of this computer, or a Personal one, into a project of the Space.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.deviceConfig.moveSecretToProject(context.actor, {
				name: input.name,
				from: input.from,
				project: context.project,
			}),
		),
	spaceSecrets: protectedProcedure
		.route({
			summary:
				"Lists the secrets of the Space, with who set each, when, and the flows that use it.",
		})
		.output(output(projectSecretListSchema))
		.handler(async ({ context }) =>
			listed(
				await context.configUse.sharedSecrets(
					{ spaceId: context.spaceId, actor: context.actor },
					"space",
				),
				await context.access.can(SAVING),
			),
		),
	setSpaceSecret: permitted(SAVING)
		.route({
			summary:
				"Saves a secret of the Space, or replaces its value. The value never comes back.",
		})
		.output(output(z.void()))
		.input(z.object({ name: secretNameSchema, value: z.string().min(1) }))
		.handler(async ({ context, input }) =>
			context.deviceConfig.saveSpaceSecret(context.actor, {
				spaceId: context.spaceId,
				name: input.name,
				value: input.value,
			}),
		),
	removeSpaceSecret: permitted(SAVING)
		.route({ summary: "Removes a secret of the Space." })
		.output(output(z.void()))
		.input(z.object({ name: secretNameSchema }))
		.handler(async ({ context, input }) =>
			context.deviceConfig.removeSpaceSecret(context.actor, {
				spaceId: context.spaceId,
				name: input.name,
			}),
		),
	moveSecretToSpace: ownerSaving
		.route({
			summary:
				"Moves a secret of this computer, or a Personal one, into the Space.",
		})
		.output(output(z.void()))
		.input(z.object({ name: secretNameSchema, from: secretScopeSchema }))
		.handler(async ({ context, input }) =>
			context.deviceConfig.moveSecretToSpace(context.actor, {
				name: input.name,
				from: input.from,
				spaceId: context.spaceId,
			}),
		),
	moveSecretFromSpace: ownerSaving
		.route({
			summary:
				"Moves a secret of the Space to this computer, or to its owner's Personal secrets.",
		})
		.output(output(z.void()))
		.input(z.object({ name: secretNameSchema, to: secretScopeSchema }))
		.handler(async ({ context, input }) =>
			context.deviceConfig.moveSecretFromSpace(context.actor, {
				spaceId: context.spaceId,
				name: input.name,
				to: input.to,
			}),
		),
	moveSecretFromDevice: projectProcedure(
		projectInput.extend({
			name: secretNameSchema,
			deviceId: z.string().min(1).max(64),
		}),
		ownerSaving,
	)
		.route({
			summary:
				"Moves a secret saved on another of your devices into a project of the Space. That device moves its own value.",
		})
		.output(output(z.void()))
		.handler(({ context, input }) =>
			context.devices.moveSecretOn(input.deviceId, input.name, {
				to: "project",
				...context.project,
			}),
		),
};
