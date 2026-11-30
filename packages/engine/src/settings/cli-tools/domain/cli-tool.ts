import { cliNameSchema, type Login, loginSchema } from "@nightshift/flows";
import { z } from "zod";

const gitHostSchema = z
	.string()
	.trim()
	.toLowerCase()
	.regex(
		/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/,
		"Use a host name only, for example github.com.",
	);

export const cliToolGitSchema = z.object({
	host: gitHostSchema,
	helper: z.string().trim().min(1).max(200).default("auth git-credential"),
});
export type CliToolGit = z.infer<typeof cliToolGitSchema>;

export const cliToolInputSchema = z.object({
	name: cliNameSchema,
	program: cliNameSchema.optional(),
	description: z.string().trim().max(500).optional(),
	login: loginSchema.optional(),
	git: cliToolGitSchema.optional(),
});
export type CliToolInput = z.input<typeof cliToolInputSchema>;

export type CliTool = {
	name: string;
	program: string | null;
	description: string | null;
	login: Login | null;
	git: CliToolGit | null;
	updatedAt: number;
};

export type CliToolEntry = Omit<CliTool, "name">;

export const programOf = (tool: Pick<CliTool, "name" | "program">): string =>
	tool.program ?? tool.name;

const readableOrNull = <T>(schema: z.ZodType<T>) =>
	z
		.custom<unknown>((value) => value !== undefined)
		.pipe(schema.nullable().catch(null));

const entrySchema = z.object({
	description: z.string().nullable(),
	program: readableOrNull(cliNameSchema),
	login: readableOrNull(loginSchema),
	git: readableOrNull(cliToolGitSchema),
	updatedAt: z.number(),
});

export function readCliTools(
	entries: Iterable<[string, unknown]>,
): Map<string, CliTool> {
	const out = new Map<string, CliTool>();
	for (const [name, value] of entries) {
		const entry = entrySchema.safeParse(value);
		if (!entry.success || !cliNameSchema.safeParse(name).success) continue;
		out.set(name, { name, ...entry.data });
	}
	return out;
}

function loginOrNull(login: Login | undefined): Login | null {
	if (!login) return null;
	const empty =
		Object.keys(login.env).length === 0 &&
		login.folder === undefined &&
		login.signIn === undefined;
	return empty ? null : login;
}

export function cliToolSave(input: CliToolInput, now: () => number): CliTool {
	const parsed = cliToolInputSchema.parse(input);
	return {
		name: parsed.name,
		program:
			parsed.program && parsed.program !== parsed.name ? parsed.program : null,
		description: parsed.description || null,
		login: loginOrNull(parsed.login),
		git: parsed.git ?? null,
		updatedAt: now(),
	};
}
