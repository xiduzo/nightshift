import { z } from "zod";
import { isRecord } from "../../json";
import {
	jsonSchemaSchema,
	type NodeCheck,
	nodeBase,
	outputInferredSchema,
} from "../base";
import {
	checkOptions,
	type NodeDefinition,
	noEndedLabel,
	outcomeColorSchema,
	type Position,
	takesNoValue,
} from "../definition";
import { labelSchema, secretNameSchema } from "../names";
import { placed, placedPlain } from "../profile";

export const DATA_EXIT_CODE = "data";

export const commandExitSchema = z.object({
	name: labelSchema,
	code: z
		.union([z.number().int().min(0).max(255), z.literal(DATA_EXIT_CODE)])
		.optional(),
	description: z.string().optional(),
	color: outcomeColorSchema.optional(),
});
export type CommandExit = z.infer<typeof commandExitSchema>;

export const PASS_FAIL_EXITS: CommandExit[] = [
	{ name: "pass", code: 0 },
	{ name: "fail" },
];

export const DEFAULT_COMMAND_EXITS: CommandExit[] = [
	{
		name: "success",
		code: 0,
		description: "The command succeeded.",
		color: "green",
	},
	{ name: "failure", code: 1, description: "General error.", color: "red" },
	{ name: "other", description: "Any other exit code.", color: "gray" },
];

export const STANDARD_EXIT_CODES: CommandExit[] = [
	{
		name: "success",
		code: 0,
		description: "The command succeeded.",
		color: "green",
	},
	{ name: "failure", code: 1, description: "General error.", color: "red" },
	{
		name: "misuse",
		code: 2,
		description: "Wrong use of a shell builtin or wrong arguments.",
		color: "orange",
	},
	{
		name: "cannot-execute",
		code: 126,
		description: "The command was found but cannot run.",
		color: "red",
	},
	{
		name: "not-found",
		code: 127,
		description: "The command was not found.",
		color: "red",
	},
	{
		name: "cancelled",
		code: 130,
		description: "Stopped with Ctrl+C (SIGINT).",
		color: "amber",
	},
	{
		name: "killed",
		code: 137,
		description: "Killed (SIGKILL), often out of memory.",
		color: "red",
	},
	{
		name: "terminated",
		code: 143,
		description: "Terminated (SIGTERM).",
		color: "amber",
	},
];

export const commandNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("command"),
	command: z.string().min(1),
	stdout: z.enum(["text", "json"]).default("text"),
	output: jsonSchemaSchema.optional(),
	outputInferred: outputInferredSchema,
	exits: z.array(commandExitSchema).min(1).optional(),
	secrets: z.array(secretNameSchema).optional(),
});
export type CommandNode = z.infer<typeof commandNodeSchema>;

export function commandExits(node: Pick<CommandNode, "exits">): CommandExit[] {
	return node.exits ?? PASS_FAIL_EXITS;
}

export function exitFor(
	node: Pick<CommandNode, "exits">,
	code: number | null,
): CommandExit | undefined {
	const exits = commandExits(node);
	return (
		(code === null ? undefined : exits.find((exit) => exit.code === code)) ??
		exits.find((exit) => exit.code === undefined)
	);
}

export function dataExitFor(
	node: Pick<CommandNode, "exits">,
	data: unknown,
): CommandExit | undefined {
	if (!isRecord(data)) {
		return undefined;
	}
	const { outcome } = data;
	if (typeof outcome !== "string") return undefined;
	return commandExits(node).find((exit) => exit.name === outcome);
}

export function isChosenExit(
	node: Pick<CommandNode, "exits">,
	outcome: string,
): boolean {
	return commandExits(node).some(
		(exit) =>
			exit.name === outcome &&
			(exit.code === 0 || exit.code === DATA_EXIT_CODE),
	);
}

export function commandHasData(
	node: Pick<CommandNode, "command" | "stdout" | "output">,
): boolean {
	return (
		node.stdout === "json" ||
		node.output !== undefined ||
		node.command.includes("NS_OUTPUT")
	);
}

export const commandOutputFields = [
	"outcome",
	"exit_code",
	"log_tail",
	"data",
	"visit",
] as const;

export function checkCommandNode(node: CommandNode, check: NodeCheck): void {
	check.commandTemplate(node.command, "command");
	const secrets = new Set<string>();
	for (const name of node.secrets ?? []) {
		if (secrets.has(name)) {
			check.error(
				`Command node "${node.id}" names the secret ${name} more than once.`,
			);
		}
		secrets.add(name);
	}
	if (node.exits !== undefined) {
		checkOptions(
			node.id,
			commandExits(node).map((exit) => exit.name),
			{ title: "Command", kind: "exit", picker: "the command ends on" },
			() => true,
			check,
		);
		checkExits(node, check);
	}
}

function checkExits(node: CommandNode, check: NodeCheck): void {
	const codes = new Set<number>();
	const exits = commandExits(node);
	for (const exit of exits) {
		if (exit.code === undefined || exit.code === DATA_EXIT_CODE) continue;
		if (codes.has(exit.code)) {
			check.error(
				`Command node "${node.id}" has the exit code ${exit.code} more than once.`,
			);
		}
		codes.add(exit.code);
	}
	const catchAll = exits.filter((exit) => exit.code === undefined);
	if (catchAll.length > 1) {
		check.error(
			`Command node "${node.id}" has ${catchAll.length} exits without a code (${catchAll.map((e) => `"${e.name}"`).join(", ")}). Keep one: it catches every other code.`,
		);
	} else if (catchAll.length === 1 && exits.at(-1) !== catchAll[0]) {
		check.error(
			`Command node "${node.id}": the exit "${catchAll[0]?.name}" catches every other code. Put it last.`,
		);
	} else if (catchAll.length === 0) {
		check.warning(
			`Command node "${node.id}" has no exit for other codes: the step fails on any other code.`,
		);
	}
}

export function commandNode(id: string, position: Position): CommandNode {
	return {
		id,
		type: "command",
		position,
		command: "",
		stdout: "text",
		exits: DEFAULT_COMMAND_EXITS.map((exit) => ({ ...exit })),
	};
}

export const commandDefinition = {
	type: "command",
	label: "Command",
	family: "do",
	standsIn: true,
	outcomes: (node) => commandExits(node).map((exit) => exit.name),
	outcomeColor: (node, outcome) =>
		commandExits(node).find((exit) => exit.name === outcome)?.color,
	outputFields: commandOutputFields,
	check: checkCommandNode,
	texts: [{ at: "command", kind: "command" }],
	plain: [...placedPlain, "exits[].description"],
	secrets: (node) => node.secrets ?? [],
	endsFlow: isChosenExit,
	endedLabel: noEndedLabel,
	touchesDevice: () => true,
	typedOutputField: () => "data",
	mainOutputField: (node) => (commandHasData(node) ? "data" : "log_tail"),
	newNodes: { command: { id: "check", takes: "nothing", create: commandNode } },
	takeValue: takesNoValue,
	sample: {
		id: "check",
		type: "command",
		position: { x: 0, y: 0 },
		command: "bun test",
		exits: [
			{ name: "pass", code: 0 },
			{ name: "fail", description: "Any other exit code." },
		],
	},
} satisfies NodeDefinition<CommandNode, z.input<typeof commandNodeSchema>>;
