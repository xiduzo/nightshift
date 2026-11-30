import { z } from "zod";
import {
	jsonSchemaSchema,
	type NodeCheck,
	nodeBase,
	outputInferredSchema,
} from "../base";
import {
	type BuiltInOutcome,
	endsOnPass,
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	noSecrets,
	type Position,
} from "../definition";

export const CONVERT_FORMATS = [
	"json",
	"csv",
	"yaml",
	"xml",
	"feed",
	"markdown-table",
	"html",
	"text",
] as const;
export const convertFormatSchema = z.enum(CONVERT_FORMATS);
export type ConvertFormat = z.infer<typeof convertFormatSchema>;

export const CONVERT_FORMAT_LABEL = {
	json: "JSON",
	csv: "CSV",
	yaml: "YAML",
	xml: "XML",
	feed: "RSS or Atom feed",
	"markdown-table": "Markdown table",
	html: "HTML",
	text: "Text",
} as const satisfies Record<ConvertFormat, string>;

export const CONVERT_PAIRS = [
	{ from: "csv", to: "json" },
	{ from: "json", to: "csv" },
	{ from: "yaml", to: "json" },
	{ from: "json", to: "yaml" },
	{ from: "xml", to: "json" },
	{ from: "json", to: "xml" },
	{ from: "feed", to: "json" },
	{ from: "markdown-table", to: "json" },
	{ from: "json", to: "markdown-table" },
	{ from: "html", to: "text" },
] as const satisfies readonly { from: ConvertFormat; to: ConvertFormat }[];

export const DEFAULT_CONVERT_MAX_BYTES = 1024 * 1024;
export const MAX_CONVERT_BYTES = 10 * 1024 * 1024;

export const convertNodeSchema = z.object({
	...nodeBase,
	type: z.literal("convert"),
	from: convertFormatSchema,
	to: convertFormatSchema,
	value: z.string(),
	delimiter: z.string().length(1).optional(),
	maxBytes: z.number().int().positive().max(MAX_CONVERT_BYTES).optional(),
	output: jsonSchemaSchema.optional(),
	outputInferred: outputInferredSchema,
});
export type ConvertNode = z.infer<typeof convertNodeSchema>;

export const convertOutputFields = [
	"outcome",
	"data",
	"text",
	"note",
	"visit",
] as const;

export function canConvert(from: ConvertFormat, to: ConvertFormat): boolean {
	return CONVERT_PAIRS.some((pair) => pair.from === from && pair.to === to);
}

export function checkConvertNode(node: ConvertNode, check: NodeCheck): void {
	const from = CONVERT_FORMAT_LABEL[node.from];
	const to = CONVERT_FORMAT_LABEL[node.to];
	if (!canConvert(node.from, node.to)) {
		check.error(
			node.from !== "json" && node.to !== "json"
				? `Convert node "${node.id}" cannot convert ${from} to ${to}. Convert ${from} to JSON here, then JSON to ${to} in a second Convert node.`
				: `Convert node "${node.id}" cannot convert ${from} to ${to}. Choose another pair.`,
		);
	}
	if (node.value.trim() === "") {
		check.error(`Convert node "${node.id}" needs a value to convert.`);
	} else {
		check.template(node.value, "value");
	}
	if (
		node.delimiter !== undefined &&
		node.from !== "csv" &&
		node.to !== "csv"
	) {
		check.error(
			`Convert node "${node.id}" sets a delimiter, but only CSV uses one. Remove the delimiter.`,
		);
	}
	if (node.output !== undefined && node.to !== "json") {
		check.error(
			`Convert node "${node.id}" has an output schema, but it makes ${to}, not JSON. Remove the output schema.`,
		);
	}
}

export function convertNode(id: string, position: Position): ConvertNode {
	return { id, type: "convert", position, from: "csv", to: "json", value: "" };
}

export const convertDefinition = {
	type: "convert",
	label: "Convert",
	family: "shape",
	standsIn: true,
	outcomes: () => ["pass", "fail"] satisfies BuiltInOutcome[],
	outcomeColor: noOwnColors,
	outputFields: convertOutputFields,
	check: checkConvertNode,
	texts: [{ at: "value" }],
	plain: ["delimiter"],
	secrets: noSecrets,
	endsFlow: endsOnPass,
	endedLabel: noEndedLabel,
	touchesDevice: () => false,
	typedOutputField: (node) => (node.to === "json" ? "data" : null),
	mainOutputField: (node) => (node.to === "json" ? "data" : "text"),
	newNodes: {
		convert: { id: "convert", takes: "value", create: convertNode },
	},
	takeValue: (node, value) => ({ ...node, value: `{{${value.ref}}}` }),
	sample: {
		id: "news",
		type: "convert",
		position: { x: 0, y: 0 },
		from: "feed",
		to: "json",
		value: "{{fetch.body}}",
	},
} satisfies NodeDefinition<ConvertNode, z.input<typeof convertNodeSchema>>;
