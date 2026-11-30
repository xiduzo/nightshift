import { z } from "zod";
import { type NodeCheck, nodeBase } from "../base";
import {
	type NodeDefinition,
	noOwnColors,
	noSecrets,
	type Position,
	takesNoValue,
} from "../definition";

export const endStatusSchema = z.enum(["done", "nothing-to-do", "failed"]);
export type EndStatus = z.infer<typeof endStatusSchema>;

const textReportSchema = z.object({
	kind: z.literal("text"),
	text: z.string(),
});

const fileReportSchema = z.object({
	kind: z.literal("file"),
	path: z.string(),
});

const endReportSchema = z.discriminatedUnion("kind", [
	textReportSchema,
	fileReportSchema,
]);

export const endNodeSchema = z.object({
	...nodeBase,
	type: z.literal("end"),
	status: endStatusSchema,
	message: z.string().optional(),
	report: endReportSchema.optional(),
});
export type EndNode = z.infer<typeof endNodeSchema>;

export const endOutputFields = [
	"outcome",
	"message",
	"report",
	"visit",
] as const;

export const MAX_REPORT_BYTES = 64 * 1024;

export function endMessage(rendered: string): string | null {
	const line = rendered
		.split("\n")
		.map((text) => text.trim())
		.find((text) => text !== "");
	return line ?? null;
}

const LINE_FEED = 0x0a;

export function reportText(rendered: string): { text: string; cut: boolean } {
	const text = rendered.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
	const bytes = new TextEncoder().encode(text);
	if (bytes.length <= MAX_REPORT_BYTES) return { text, cut: false };
	let end = bytes.subarray(0, MAX_REPORT_BYTES + 1).lastIndexOf(LINE_FEED);
	if (end <= 0) {
		end = MAX_REPORT_BYTES;
		while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end -= 1;
	}
	return {
		text: new TextDecoder().decode(bytes.subarray(0, end)).trimEnd(),
		cut: true,
	};
}

export function checkEndNode(node: EndNode, check: NodeCheck): void {
	if (node.message !== undefined) check.template(node.message, "message");
	const { report } = node;
	if (report?.kind === "text") check.template(report.text, "report");
	if (report?.kind === "file") {
		check.template(report.path, "report file");
		const problem = reportPathProblem(report.path);
		if (problem !== null) {
			check.error(`The report file of "${node.id}" ${problem}`);
		}
	}
}

function reportPathProblem(path: string): string | null {
	const text = path.trim();
	if (text === "") {
		return "has no path. Name the file the run writes, for example report.md.";
	}
	if (text.startsWith("/")) {
		return "starts with /. Give a path inside the folder the run works in, for example report.md.";
	}
	const parts = text.split("/").filter((part) => !part.includes("{{"));
	if (parts.includes("..")) {
		return 'leaves the folder the run works in. Remove ".." from the path.';
	}
	if (parts.includes(".git")) {
		return "is in .git. Pick a file the run writes.";
	}
	return null;
}

export function endNode(id: string, position: Position): EndNode {
	return { id, type: "end", position, status: "done", message: "" };
}

export const endDefinition = {
	type: "end",
	label: "End",
	family: "compose",
	standsIn: false,
	outcomes: () => [],
	outcomeColor: noOwnColors,
	outputFields: endOutputFields,
	check: checkEndNode,
	texts: [{ at: "message" }, { at: "report.text" }, { at: "report.path" }],
	plain: [],
	secrets: noSecrets,
	endsFlow: () => true,
	endedLabel: (node) => node.status,
	touchesDevice: () => false,
	typedOutputField: () => null,
	mainOutputField: () => "message",
	newNodes: { end: { id: "end", takes: "nothing", create: endNode } },
	takeValue: takesNoValue,
	sample: {
		id: "no_work",
		type: "end",
		position: { x: 0, y: 0 },
		status: "nothing-to-do",
		message: "Nothing new about {{topic}}",
	},
} satisfies NodeDefinition<EndNode, z.input<typeof endNodeSchema>>;
