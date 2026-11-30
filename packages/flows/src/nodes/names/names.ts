import { z } from "zod";

export const nameSchema = z
	.string()
	.regex(
		/^[a-z][a-z0-9_]{0,39}$/,
		"Use lowercase letters, digits and _, starting with a letter.",
	);
export const nodeIdSchema = nameSchema;

export const secretNameSchema = z
	.string()
	.regex(
		/^[A-Za-z_][A-Za-z0-9_]{0,127}$/,
		"Use letters, digits and _, starting with a letter or _.",
	);

export const flowNameSchema = z
	.string()
	.regex(
		/^[a-z0-9][a-z0-9-]{0,59}$/,
		"Use lowercase letters, digits and -, starting with a letter or digit.",
	);

export const kitNameSchema = z
	.string()
	.regex(
		/^kit:[a-z0-9][a-z0-9-]{0,29}\/[a-z0-9][a-z0-9-]{0,59}$/,
		"Name a kit as kit:<group>/<name>, for example kit:github/publish-draft-pr.",
	);

export const calledFlowNameSchema = z.union([flowNameSchema, kitNameSchema]);

export const labelSchema = z
	.string()
	.regex(
		/^[a-z][a-z0-9-]{0,29}$/,
		"Use lowercase letters, digits and -, starting with a letter.",
	);

export const reservedOutcomes = [
	"error",
	"stopped",
	"interrupted",
	"waiting",
] as const;

export const reservedNames = ["run", "vars"] as const;

export const ruleOwnNames = ["previous", "current"] as const;

export const templateOwnNames = ["cascade"] as const;
