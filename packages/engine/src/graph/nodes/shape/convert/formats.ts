import type { ConvertNode, JsonValue } from "@nightshift/flows";
import { readCsv, writeCsv } from "./csv";
import { readFeed } from "./feed";
import { htmlToText } from "./html";
import { readMarkdownTable, writeMarkdownTable } from "./markdown-table";
import { ConvertProblem } from "./problem";
import { readXml, writeXml } from "./xml";
import { readYaml, writeYaml } from "./yaml";

export type Converted =
	| { kind: "data"; data: JsonValue }
	| { kind: "text"; text: string };

export function convertValue(
	node: Pick<ConvertNode, "from" | "to" | "delimiter">,
	value: { json: JsonValue } | { text: string },
): Converted {
	if ("json" in value) {
		return { kind: "text", text: writeText(node, value.json) };
	}
	return readText(node, value.text);
}

function writeText(
	{ from, to, delimiter }: Pick<ConvertNode, "from" | "to" | "delimiter">,
	json: JsonValue,
): string {
	switch (to) {
		case "csv":
			return writeCsv(json, delimiter);
		case "yaml":
			return writeYaml(json);
		case "xml":
			return writeXml(json);
		case "markdown-table":
			return writeMarkdownTable(json);
		default:
			throw new ConvertProblem(`Night Shift cannot convert ${from} to ${to}.`);
	}
}

function readText(
	{ from, to, delimiter }: Pick<ConvertNode, "from" | "to" | "delimiter">,
	text: string,
): Converted {
	if (from === "html" && to === "text") {
		return { kind: "text", text: htmlToText(text) };
	}
	if (to === "json") {
		switch (from) {
			case "csv":
				return { kind: "data", data: readCsv(text, delimiter) };
			case "yaml":
				return { kind: "data", data: readYaml(text) };
			case "xml":
				return { kind: "data", data: readXml(text) };
			case "feed":
				return { kind: "data", data: readFeed(text) };
			case "markdown-table":
				return { kind: "data", data: readMarkdownTable(text) };
		}
	}
	throw new ConvertProblem(`Night Shift cannot convert ${from} to ${to}.`);
}
