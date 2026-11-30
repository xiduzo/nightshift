import type { NodeSample } from "@nightshift/client";
import {
	BRANCH_RUN_FIELDS,
	checkDraft,
	type DraftMessages,
	type Flow,
	type FlowCheck,
	type FlowNode,
	type FlowPlace,
	type FolderNeed,
	isOptionNode,
	type ListSource,
	lookupRef,
	nodeOptions,
	type ProfileRef,
	type ProjectFlowMap,
	type TemplateContext,
	type TemplateField,
	type TemplateNode,
	templateScope,
	type WaitUntil,
} from "@nightshift/flows";
import { gist } from "../../canvas";

export const WAIT_KINDS: Record<WaitUntil["kind"], string> = {
	duration: "A duration",
	time: "A time",
	command: "A command",
	signal: "A signal",
	any: "A signal or a command",
	url: "A URL",
};

export const SOURCE_KINDS: Record<ListSource["kind"], string> = {
	json: "A JSON value",
	command: "A command",
};

export function optionNoun(node: FlowNode): "option" | "outcome" | "exit" {
	if (node.type === "decision") return "option";
	return node.type === "command" ? "exit" : "outcome";
}

export function missingConnectionMessage(name: string): string {
	return `No connection named ${name}. The flow cannot run until you add it under Tools in Settings.`;
}

export function missingProfileMessage(_profile: ProfileRef): string {
	return "Its device no longer has this profile. The flow cannot run until you pick another profile.";
}

export function missingDeviceMessage(node: Pick<FlowNode, "type">): string {
	const what = node.type === "call" ? "computer" : "device";
	return `This ${what} is no longer in this Space, or you cannot use it. Choose another ${what}.`;
}

export function programWithoutLoginMessage(
	program: string,
	tools: readonly string[],
): string {
	const each = tools.length === 1 ? "it runs" : "each runs";
	return `${program} runs without a login in a command. Use ${tools.join(" or ")} instead: ${each} ${program} signed in.`;
}

export function refusesCommandsMessage(
	_node: Pick<FlowNode, "id">,
	mode: "acceptEdits" | "default",
): string {
	const name = mode === "acceptEdits" ? "Accept edits" : "Ask for each tool";
	return `${name} runs no commands without you, such as git commit, except its CLI tools. Pick Auto for this node or its profile.`;
}

export function needsFolderMessage(need: FolderNeed): string {
	switch (need.kind) {
		case "kit":
			return `"${need.label}" works in the project's folder. This project has no folder, so this step fails.`;
		case "flow":
			return `"${need.flow}" has a step that needs the project's folder. This project has no folder, so that step fails.`;
		case "git":
			return "This command runs git, but this project has no folder. Each run starts in an empty folder of its own.";
		case "branch":
			return `{{run.${need.field}}} is always empty. A project without a folder has no branches.`;
	}
}

export type TemplateVariable = {
	text: string;
	label: string;
	json: boolean;
	description?: string;
	sample?: string;
};

export type VariableGroup = {
	scope: string;
	variables: TemplateVariable[];
};

type Samples = ReadonlyMap<string, NodeSample>;

export function templateVariables(
	flow: Flow,
	nodeId: string | null,
	options: {
		flows?: ProjectFlowMap;
		initialValue?: boolean;
		samples?: Samples | null;
		folder?: boolean;
	} = {},
): VariableGroup[] {
	const { samples, folder, ...scopeOptions } = options;
	const scope = templateScope(flow, scopeOptions);
	const context = samples ? sampleContext(samples) : null;
	const groups: VariableGroup[] = [];
	if (scope.inputs.length > 0) {
		groups.push({
			scope: "inputs",
			variables: scope.inputs.map((field) =>
				variableOf(field, field.name, field.description, context),
			),
		});
	}
	if (scope.vars && scope.vars.length > 0) {
		groups.push({
			scope: "vars",
			variables: scope.vars.map((field) => {
				const type =
					flow.variables?.find((variable) => variable.name === field.name)
						?.type ?? "text";
				return variableOf(
					field,
					field.name,
					field.description ? `${type}: ${field.description}` : type,
				);
			}),
		});
	}
	for (const node of scope.nodes) {
		if (node.id === nodeId) continue;
		const own = flow.nodes.find((candidate) => candidate.id === node.id);
		groups.push({
			scope: node.id,
			variables: nodeVariables(node, own, context),
		});
	}
	const branchless: readonly string[] =
		folder === false ? BRANCH_RUN_FIELDS : [];
	groups.push({
		scope: "run",
		variables: scope.run
			.filter((field) => !branchless.includes(field.name))
			.map((field) => variableOf(field, field.name)),
	});
	return groups;
}

function nodeVariables(
	node: TemplateNode,
	own: FlowNode | undefined,
	context: TemplateContext | null,
): TemplateVariable[] {
	const keyWords =
		own?.type === "value"
			? "A field of the value"
			: "A field of the output schema";
	return [
		...node.fields.map((field) =>
			variableOf(
				field,
				field.name,
				field.output
					? (field.description ??
							`An output of ${own?.type === "call" ? own.flow : "the called flow"}`)
					: undefined,
				context,
			),
		),
		...node.fields.flatMap((field) =>
			(field.keys ?? []).map((key) =>
				variableOf(key, `${field.name}.${key.name}`, keyWords, context),
			),
		),
	];
}

function variableOf(
	field: TemplateField,
	label: string,
	description?: string,
	context?: TemplateContext | null,
): TemplateVariable {
	const sample = context ? sampleOf(context, field) : null;
	return {
		text: `{{${field.ref}}}`,
		label,
		json: field.json,
		...(description === undefined ? {} : { description }),
		...(sample === null ? {} : { sample }),
	};
}

const NO_RUN = {} as TemplateContext["run"];

function sampleContext(samples: Samples): TemplateContext {
	const nodes: TemplateContext["nodes"] = {};
	let newest: NodeSample | undefined;
	for (const [id, sample] of samples) {
		nodes[id] = sample.outputs;
		if (
			newest === undefined ||
			(newest.endedAt !== null &&
				(sample.endedAt === null || sample.endedAt > newest.endedAt))
		)
			newest = sample;
	}
	return { nodes, inputs: newest?.inputs ?? {}, run: NO_RUN };
}

function sampleOf(
	context: TemplateContext,
	field: TemplateField,
): string | null {
	const [name = "", ...path] = field.ref.split(".");
	return gist(lookupRef(context, { name, path }), {
		shape: field.schema,
		lastLine: path.length === 1 && path[0] === "log_tail",
	});
}

const FIELD_MESSAGES: Record<string, string> = {
	command: "The command is empty.",
	prompt: "Write the prompt.",
	options: "A decision needs at least one option.",
	outcomes: "An agent with its own outcomes needs at least one.",
	output: "The output schema must be a JSON object.",
	model: "Set a model.",
	skill: "The skill name is empty.",
	timeoutMinutes: "The timeout must be a whole number of minutes above 0.",
	max: "The max must be a whole number above 0.",
	id: "Use lowercase letters, digits and _, starting with a letter.",
	idleMinutes: "The idle timeout must be a whole number of minutes above 0.",
	maxTurns: "Max turns must be a whole number above 0.",
	flow: "Pick a flow to run.",
	"each.as": "Pick the input that gets the item.",
	"each.source.value": "Set the list: a template that gives a JSON array.",
	"each.source.command": "The source command is empty.",
	"each.maxItems": "Max items must be a whole number above 0.",
	expression: "Write the expression.",
	"until.minutes": "The wait must be a whole number of minutes above 0.",
	"until.at": "Set the time to wait for.",
	"until.command": "The command to wait for is empty.",
	"until.everyMinutes":
		"The interval must be a whole number of minutes above 0.",
	"until.name":
		"Signal name: use lowercase letters, digits and -, starting with a letter.",
	"until.signal.name":
		"Signal name: use lowercase letters, digits and -, starting with a letter.",
	"until.command.command": "The command to wait for is empty.",
	"until.command.everyMinutes":
		"The interval must be a whole number of minutes above 0.",
	connection: "Pick an MCP server.",
	tool: "Pick a tool.",
};

const POLICY_MESSAGES: Record<string, string> = {
	usageLimitFirstWaitMinutes:
		"Run policy: the first usage-limit wait must be above 0.",
	usageLimitMaxWaitMinutes:
		"Run policy: the longest usage-limit wait must be above 0.",
	networkGraceMinutes: "Run policy: the network grace must be above 0.",
	maxSteps: "Run policy: max steps must be a whole number above 0.",
	budgetUsd: "Run policy: the budget must be above 0.",
	maxTurns: "Run policy: max turns must be a whole number above 0.",
	idleMinutes: "Run policy: the idle timeout must be above 0.",
};

const MESSAGES: DraftMessages = {
	schemaIssue: (flow, issue) => {
		const [scope, index, ...rest] = issue.path;
		if (scope === "start") return "Pick a start node.";
		const field = rest.map(String).join(".");
		return (
			ioMessage(flow, scope, index, rest) ??
			writeMessage(flow, scope, index, rest) ??
			FIELD_MESSAGES[field] ??
			optionMessage(flow, index, rest) ??
			bindingMessage(scope, index, rest) ??
			haltOnMessage(flow, index, rest) ??
			(scope === "policy" ? POLICY_MESSAGES[String(index)] : undefined) ??
			`${field || String(scope)}: ${issue.message}`
		);
	},
	missingConnection: missingConnectionMessage,
	missingProfile: missingProfileMessage,
	missingDevice: (_id, node) => missingDeviceMessage(node),
	missingFlowDevice: () =>
		"This flow runs on a device that is no longer in this Space. Choose another device in the flow's settings.",
	programWithoutLogin: programWithoutLoginMessage,
	refusesCommands: refusesCommandsMessage,
	needsFolder: needsFolderMessage,
};

export type OpenTemplate = { start: number; query: string };

export function openTemplate(
	text: string,
	cursor: number,
): OpenTemplate | null {
	const match = /\{\{\s*([\w.-]*)$/.exec(text.slice(0, cursor));
	return match ? { start: match.index, query: match[1] ?? "" } : null;
}

export function matchVariables(
	groups: readonly VariableGroup[],
	query: string,
): VariableGroup[] {
	const needle = query.toLowerCase();
	return groups
		.map(({ scope, variables }) => ({
			scope,
			variables: variables.filter((variable) =>
				variable.text.slice(2, -2).toLowerCase().includes(needle),
			),
		}))
		.filter((group) => group.variables.length > 0);
}

export function completeTemplate(
	text: string,
	cursor: number,
	open: OpenTemplate,
	variable: TemplateVariable,
): { text: string; cursor: number } {
	const rest = /^[\w.-]*(?:\s*\}\})?/.exec(text.slice(cursor))?.[0] ?? "";
	return {
		text:
			text.slice(0, open.start) +
			variable.text +
			text.slice(cursor + rest.length),
		cursor: open.start + variable.text.length - (variable.json ? 2 : 0),
	};
}

export function checkFlow(flow: Flow, place: FlowPlace): FlowCheck {
	return checkDraft(flow, MESSAGES, place);
}

function optionMessage(
	flow: Flow,
	index: PropertyKey | undefined,
	rest: PropertyKey[],
): string | undefined {
	const [list, at, field] = rest;
	if (
		(list !== "options" && list !== "outcomes" && list !== "exits") ||
		field !== "name"
	)
		return;
	const node = typeof index === "number" ? flow.nodes[index] : undefined;
	if (!node || !isOptionNode(node)) return;
	const name = nodeOptions(node)[Number(at)]?.name ?? "";
	const kind =
		list === "options" ? "Option" : list === "exits" ? "Exit" : "Outcome";
	return name === ""
		? `A ${kind.toLowerCase()} has no name.`
		: `${kind} "${name}": use lowercase letters, digits and -, starting with a letter.`;
}

function ioMessage(
	flow: Flow,
	scope: PropertyKey | undefined,
	index: PropertyKey | undefined,
	rest: PropertyKey[],
): string | undefined {
	if (
		(scope !== "inputs" && scope !== "outputs" && scope !== "variables") ||
		typeof index !== "number"
	)
		return;
	const kind =
		scope === "inputs" ? "Input" : scope === "outputs" ? "Output" : "Variable";
	const list =
		scope === "inputs"
			? flow.inputs
			: scope === "outputs"
				? flow.outputs
				: (flow.variables ?? []);
	const name = list[index]?.name ?? "";
	if (rest[0] !== "name") {
		return `${kind} "${name}": ${rest.map(String).join(".")} is not valid.`;
	}
	return name === ""
		? `An ${kind.toLowerCase()} has no name.`
		: `${kind} "${name}": use lowercase letters, digits and _, starting with a letter.`;
}

function writeMessage(
	flow: Flow,
	scope: PropertyKey | undefined,
	index: PropertyKey | undefined,
	rest: PropertyKey[],
): string | undefined {
	const [list, at, field, outcome] = rest;
	if (scope !== "nodes" || list !== "set" || typeof index !== "number") return;
	const write = flow.nodes[index]?.set?.[Number(at)];
	if (field === "variable") {
		return write?.variable
			? `Set variables: "${write.variable}" is not a valid variable name.`
			: "Set variables: pick a variable.";
	}
	if (field === "on") {
		const name = write?.on?.[Number(outcome)] ?? "";
		return `Set variables: "${name}" is not a valid outcome.`;
	}
	return `Set variables: ${rest.slice(2).map(String).join(".")} is not valid.`;
}

function bindingMessage(
	scope: PropertyKey | undefined,
	index: PropertyKey | undefined,
	rest: PropertyKey[],
): string | undefined {
	const [list, key] = rest;
	if (scope !== "nodes" || list !== "inputs" || typeof index !== "number")
		return;
	return `The binding "${String(key)}" is not a valid input name.`;
}

function haltOnMessage(
	flow: Flow,
	index: PropertyKey | undefined,
	rest: PropertyKey[],
): string | undefined {
	const [group, list, at] = rest;
	if (group !== "each" || list !== "haltOn") return;
	const node = typeof index === "number" ? flow.nodes[index] : undefined;
	if (node?.type !== "call" || !node.each) return;
	const name = node.each.haltOn[Number(at)] ?? "";
	return name === ""
		? "A halt-on label has no name."
		: `Halt-on label "${name}": use lowercase letters, digits and -, starting with a letter.`;
}

export function firstLine(text: string): string {
	return text.trim().split("\n")[0] ?? "";
}
