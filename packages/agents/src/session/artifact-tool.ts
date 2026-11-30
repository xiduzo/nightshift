import { toolDefinition } from "@tanstack/ai";
import type { AgentSessionInput } from "../port";

export const ARTIFACT_TOOL_NAME = "save_artifact";

export const ARTIFACT_INSTRUCTION = `To keep a file for the person who reviews this work, such as a screenshot or a recording, call the \`${ARTIFACT_TOOL_NAME}\` tool with its path and a short title.`;

const inputSchema: Record<string, unknown> = {
	type: "object",
	properties: {
		path: {
			type: "string",
			description:
				"The file to keep: relative to your working directory, or absolute.",
		},
		title: {
			type: "string",
			description: 'A short title for the person, for example "Login page".',
		},
	},
	required: ["path"],
	additionalProperties: false,
};

export function saveArtifactTool(
	save: NonNullable<AgentSessionInput["saveArtifact"]>,
) {
	return toolDefinition({
		name: ARTIFACT_TOOL_NAME,
		description:
			"Keep a file for the person who reviews this work: a screenshot, a recording, a report. Night Shift copies the file, so you can change or delete it afterwards.",
		inputSchema,
	}).server(async (args: unknown) => {
		const input = args as { path?: unknown; title?: unknown };
		if (typeof input?.path !== "string" || input.path.trim() === "") {
			throw new Error("Give the path of the file in `path`.");
		}
		return save({
			path: input.path,
			...(typeof input.title === "string" && input.title.trim() !== ""
				? { title: input.title.trim() }
				: {}),
		});
	});
}
