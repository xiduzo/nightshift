import type { ConvertFormat, ConvertNode } from "../nodes";

type Schema = Record<string, unknown>;

const text: Schema = { type: "string" };
const texts: Schema = { type: "array", items: text };

const ROWS: Schema = {
	type: "array",
	items: { type: "object", additionalProperties: text },
};

const FEED_ITEM_FIELDS = {
	id: text,
	title: text,
	link: text,
	summary: text,
	content: text,
	published: text,
	updated: text,
	authors: texts,
	categories: texts,
} as const;

export const FEED_ITEM_KEYS = Object.keys(
	FEED_ITEM_FIELDS,
) as readonly (keyof typeof FEED_ITEM_FIELDS)[];

export const FEED_ITEM_SHAPE: Schema = {
	type: "object",
	properties: FEED_ITEM_FIELDS,
	required: [...FEED_ITEM_KEYS],
};

const FEED_SHAPE: Schema = {
	type: "object",
	properties: {
		format: { type: "string", enum: ["rss", "atom", "rdf", "json"] },
		title: text,
		link: text,
		description: text,
		items: { type: "array", items: FEED_ITEM_SHAPE },
	},
	required: ["format", "title", "link", "description", "items"],
};

const DATA_SHAPES: Record<Exclude<ConvertFormat, "json">, Schema> = {
	csv: ROWS,
	yaml: {},
	xml: { type: "object" },
	feed: FEED_SHAPE,
	"markdown-table": ROWS,
	html: { type: "null" },
	text: { type: "null" },
};

export function convertDataShape(
	node: Pick<ConvertNode, "from" | "to">,
): Schema {
	if (node.to !== "json" || node.from === "json") return { type: "null" };
	return DATA_SHAPES[node.from];
}
