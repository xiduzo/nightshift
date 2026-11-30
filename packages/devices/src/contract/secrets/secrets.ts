import { z } from "zod";

export const PERSONAL_SECRET_MAX = 64 * 1024;

export const personalSecretNameSchema = z.object({
	name: z.string(),
	setAt: z.number(),
});
export type PersonalSecretName = z.infer<typeof personalSecretNameSchema>;

export const projectSecretNameSchema = z.object({
	name: z.string(),
	setAt: z.number(),
	setBy: z.object({ id: z.string(), name: z.string() }).nullable(),
});
export type ProjectSecretName = z.infer<typeof projectSecretNameSchema>;

export const takenSecretSchema = z.string().nullable();

export const projectRefSchema = z.object({
	spaceId: z.string().min(1),
	projectId: z.string().min(1),
});

export const spaceRefSchema = z.object({ spaceId: z.string().min(1) });

export const stepRunSchema = projectRefSchema.extend({
	runId: z.string().min(1),
});

export const secretMoveSchema = z.discriminatedUnion("to", [
	z.object({ to: z.literal("personal") }),
	projectRefSchema.extend({ to: z.literal("project") }),
	z.object({ to: z.literal("removed") }),
]);
export type SecretMove = z.infer<typeof secretMoveSchema>;
