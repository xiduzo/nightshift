import { z } from "zod";

export const cliNameSchema = z
	.string()
	.regex(
		/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/,
		"Use the program name only, for example gh or aws.",
	);

export const harnessNameSchema = z.enum([
	"claude-code",
	"opencode",
	"codex",
	"grok-build",
	"copilot",
	"gemini",
	"cursor",
	"pi",
]);
export type HarnessName = z.infer<typeof harnessNameSchema>;

export const customAgentSlugSchema = z
	.string()
	.regex(
		/^[a-z0-9][a-z0-9-]{0,39}$/,
		"Use lowercase letters, digits and -, for example goose.",
	);

export const customHarnessSchema = z.templateLiteral([
	"acp:",
	customAgentSlugSchema,
]);
export type CustomHarnessName = z.infer<typeof customHarnessSchema>;

export const agentHarnessSchema = z.union([
	harnessNameSchema,
	customHarnessSchema,
]);
export type AgentHarnessName = z.infer<typeof agentHarnessSchema>;

export const isCustomHarness = (name: string): name is CustomHarnessName =>
	name.startsWith("acp:");

export const customHarnessName = (slug: string): CustomHarnessName =>
	`acp:${slug}`;

export const customAgentSlug = (name: CustomHarnessName): string =>
	name.slice("acp:".length);

const envNameSchema = z
	.string()
	.regex(
		/^[A-Za-z_][A-Za-z0-9_]{0,127}$/,
		"Use letters, digits and _, starting with a letter or _.",
	);

export const customAgentSchema = z.object({
	slug: customAgentSlugSchema,
	label: z.string().trim().min(1).max(64),
	command: z.string().trim().min(1),
	args: z.array(z.string()).max(64).default([]),
	env: z.record(envNameSchema, z.string()).default({}),
});
export type CustomAgent = z.infer<typeof customAgentSchema>;

export const loginSchema = z
	.object({
		env: z.record(envNameSchema, z.string()).default({}),
		folder: envNameSchema.optional(),
		signIn: z
			.object({
				command: z.string().trim().min(1).max(2000),
				input: z.string().max(2000).optional(),
			})
			.optional(),
	})
	.refine((login) => login.signIn === undefined || login.folder !== undefined, {
		message:
			"A sign-in needs a folder of its own. Choose the variable that points the program at it, for example HOME.",
		path: ["folder"],
	});
export type Login = z.infer<typeof loginSchema>;

export const effortSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);

export const permissionModeSchema = z.enum([
	"default",
	"acceptEdits",
	"auto",
	"bypassPermissions",
	"plan",
]);

export const mcpServerSchema = z.union([
	z.object({
		command: z.string().min(1),
		args: z.array(z.string()).default([]),
		env: z.record(z.string(), z.string()).default({}),
	}),
	z.object({
		url: z.url(),
		headers: z.record(z.string(), z.string()).default({}),
	}),
]);
export type McpServer = z.infer<typeof mcpServerSchema>;
