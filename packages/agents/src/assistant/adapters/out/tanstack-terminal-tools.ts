import {
	type Flow,
	type FlowIssue,
	flowNameSchema,
	flowSchema,
	flowSecrets,
	type JsonValue,
	type ProjectFlowMap,
	proposalIssues,
} from "@nightshift/flows";
import { toolDefinition } from "@tanstack/ai";
import { knowledgeTools } from "../../../knowledge";
import type { BridgedTool } from "../../../port";
import { asBridgedTools } from "../../../tools";
import type { TerminalPort } from "../../application/terminal-resources";
import {
	AUTHORING_TOOLS,
	errorsOf,
	field,
	flowRows,
	issueLines,
} from "../../domain/authoring";
import { flowJson } from "../../suggestion";
import {
	chooseProject,
	projectOfFolder,
	type TerminalProject,
} from "../../terminal";
import { terminalRunTools } from "./terminal-run-tools";
import { terminalScheduleTools } from "./terminal-schedule-tools";

export type TerminalToolOptions = {
	project?: string | null;
	folder?: string | null;
	now?: () => number;
};

export const TERMINAL_TOOLS = {
	listProjects: "list_projects",
	saveFlow: "save_flow",
	startRun: "start_run",
} as const;

const projectProperty = {
	type: "string",
	description:
		"The project: its id or name from list_projects. Leave it out for the project of the folder you work in.",
};

const flowProperty = {
	type: "object",
	description: "The whole flow document, version and all.",
};

const projectOnly: Record<string, unknown> = {
	type: "object",
	properties: { project: projectProperty },
};

async function checkIn(
	port: TerminalPort,
	project: TerminalProject,
	flow: unknown,
	name: string | undefined,
): Promise<{ issues: FlowIssue[]; flows: ProjectFlowMap | undefined }> {
	const place = await port.place(project.id, name);
	return {
		issues: proposalIssues(
			name ? (place.flows?.[name] ?? null) : null,
			flow,
			place,
		),
		flows: place.flows,
	};
}

async function missingSecretLines(
	port: TerminalPort,
	project: TerminalProject,
	flow: unknown,
	flows: ProjectFlowMap | undefined,
	name: string | undefined,
): Promise<string[]> {
	const parsed = flowSchema.safeParse(flow);
	if (!parsed.success) return [];
	const used = flowSecrets(parsed.data as Flow, {
		...(flows ? { flows } : {}),
		...(name ? { name } : {}),
	});
	if (used.length === 0) return [];
	const known = await port.secretNames(project.id);
	if (!known) return [];
	const missing = used.filter((secret) => !known.has(secret));
	if (missing.length === 0) return [];
	return [
		"",
		`Not set: ${missing.join(", ")}. Night Shift has no secret of that name in the project, the Space or this computer, so the steps that use it fail. Ask the person to save it in the project's Secrets in Night Shift. Do not ask for the value.`,
	];
}

function inputsOf(value: unknown): Record<string, JsonValue> {
	if (value === undefined || value === null) return {};
	if (typeof value !== "object" || Array.isArray(value)) {
		throw new Error(
			'Give `inputs` as an object of input names and values, for example {"issue": "Fix the login"}.',
		);
	}
	return value as Record<string, JsonValue>;
}

export function terminalTools(
	port: TerminalPort,
	options: TerminalToolOptions = {},
): BridgedTool[] {
	async function projectOf(args: unknown): Promise<TerminalProject> {
		const given = field(args, "project");
		const wanted =
			typeof given === "string" && given.trim() !== ""
				? given.trim()
				: options.project?.trim() || null;
		const choice = chooseProject(
			await port.projects(),
			wanted,
			options.folder ?? null,
		);
		switch (choice.kind) {
			case "found":
				return choice.project;
			case "unknown":
				throw new Error(
					`Night Shift has no project "${choice.wanted}". Call ${TERMINAL_TOOLS.listProjects} for the ids and names.`,
				);
			case "none":
				throw new Error(
					"Night Shift has no projects yet. Add one in Night Shift first.",
				);
			case "ambiguous":
				throw new Error(
					`Name the project in \`project\`. Call ${TERMINAL_TOOLS.listProjects} for the ids and names.`,
				);
		}
	}

	return [
		toolDefinition({
			name: TERMINAL_TOOLS.listProjects,
			description:
				"The projects of Night Shift on this computer: id, name and folder. The other tools take one in `project`.",
			inputSchema: { type: "object", properties: {} },
		}).server(async () => {
			const projects = await port.projects();
			if (projects.length === 0) return "Night Shift has no projects yet.";
			const here = options.folder
				? projectOfFolder(projects, options.folder)
				: undefined;
			return JSON.stringify(
				projects.map((p) => ({ ...p, current: p.id === here?.id })),
				null,
				2,
			);
		}),
		toolDefinition({
			name: AUTHORING_TOOLS.listFlows,
			description:
				"The project's flows: name, description, inputs, outputs and steps. A Subflow (`call`) node can run one of them.",
			inputSchema: projectOnly,
		}).server(async (args: unknown) => {
			const project = await projectOf(args);
			const rows = flowRows(await port.flows(project.id));
			return rows.length > 0
				? JSON.stringify(rows, null, 2)
				: `The project "${project.name}" has no flows yet.`;
		}),
		toolDefinition({
			name: AUTHORING_TOOLS.getFlow,
			description:
				"One flow of the project as Night Shift keeps it, as JSON, by its name: with the nodes' positions and the Sections. To change a flow, start from this and keep what you do not change.",
			inputSchema: {
				type: "object",
				properties: {
					project: projectProperty,
					name: { type: "string", description: "The flow's name." },
				},
				required: ["name"],
			},
		}).server(async (args: unknown) => {
			const name = field(args, "name");
			if (typeof name !== "string" || name.trim() === "") {
				throw new Error("Give the flow's name in `name`.");
			}
			const project = await projectOf(args);
			const flows = await port.flows(project.id);
			if (!(name in flows)) {
				return `The project has no flow "${name}". Call ${AUTHORING_TOOLS.listFlows} for the names.`;
			}
			const flow = flows[name];
			return flow
				? flowJson(flow)
				: `The flow "${name}" is not valid: it does not load.`;
		}),
		toolDefinition({
			name: AUTHORING_TOOLS.listProfiles,
			description:
				'The profiles a node may name, each on its computer (a Device). Name one in a node as `"profile": { "device": <device>, "profile": <profile> }`, with both ids from this list; the step runs on that computer. An Agent Profile (`kind` agent) is for an Agent node. A Model Profile (`kind` model) is for a Decision or a Value decided by a model. The settings (harness, model, decider) show for this computer\'s profiles only.',
			inputSchema: projectOnly,
		}).server(async (args: unknown) => {
			const project = await projectOf(args);
			const profiles = await port.profiles(project.id);
			return profiles.length > 0
				? JSON.stringify(profiles, null, 2)
				: "None of your computers has a profile yet. Set the harness, model and permission mode on the node.";
		}),
		toolDefinition({
			name: AUTHORING_TOOLS.listTools,
			description:
				"What a node can use besides a profile: the CLI tools (an Agent node's `clis`), the connections (its `connections`, a Tool node's `connection`) and the skills (its `skill`, the project's own first). A command calls a CLI tool with a login (`signsIn`) by its name, such as acli-work, to run its program signed in.",
			inputSchema: projectOnly,
		}).server(async (args: unknown) => {
			const project = await projectOf(args);
			const [tools, skills] = await Promise.all([
				port.tools(),
				port.skills(project.id),
			]);
			return JSON.stringify({ ...tools, skills }, null, 2);
		}),
		toolDefinition({
			name: AUTHORING_TOOLS.checkFlow,
			description:
				"Check a whole flow as the editor does. Returns its errors and warnings. Fix every error before you save it, and every warning about a Section.",
			inputSchema: {
				type: "object",
				properties: {
					project: projectProperty,
					flow: flowProperty,
					name: {
						type: "string",
						description:
							"The name you will save it under, so a Subflow node that calls the flow itself is found.",
					},
				},
				required: ["flow"],
			},
		}).server(async (args: unknown) => {
			const project = await projectOf(args);
			const given = field(args, "name");
			const name =
				typeof given === "string" && given !== "" ? given : undefined;
			const flow = field(args, "flow");
			const { issues, flows } = await checkIn(port, project, flow, name);
			return [
				issueLines(issues),
				...(await missingSecretLines(port, project, flow, flows, name)),
			].join("\n");
		}),
		toolDefinition({
			name: TERMINAL_TOOLS.saveFlow,
			description:
				"Check a whole flow and save it as the project's flow `name`: a new flow, or a new revision of the flow of that name. The save replaces the whole flow: keep the positions and Sections of what you do not change. A flow with errors is refused: fix them and save again. Save over a flow only when the person asked you to change it.",
			inputSchema: {
				type: "object",
				properties: {
					project: projectProperty,
					name: {
						type: "string",
						description:
							"The flow's name: lowercase letters, digits and -. Example: fix-issue.",
					},
					flow: flowProperty,
				},
				required: ["name", "flow"],
			},
		}).server(async (args: unknown) => {
			const name = flowNameSchema.safeParse(field(args, "name"));
			if (!name.success) {
				throw new Error(
					"Give the flow's name in `name`: lowercase letters, digits and -. Example: fix-issue.",
				);
			}
			const project = await projectOf(args);
			const flow = field(args, "flow");
			const { issues, flows } = await checkIn(port, project, flow, name.data);
			const errors = errorsOf(issues);
			const parsed = flowSchema.safeParse(flow);
			if (errors.length > 0 || !parsed.success) {
				return [
					"Refused: the flow has errors. Fix them, then call save_flow again with the whole flow.",
					"",
					issueLines(errors),
				].join("\n");
			}
			const saved = await port.saveFlow(project.id, name.data, parsed.data);
			const warnings = saved.filter((issue) => issue.severity !== "error");
			return [
				`Saved the flow "${name.data}" in "${project.name}". Open it at ${port.flowLink(project.id, name.data)}`,
				...(warnings.length > 0 ? ["", "Warnings:", issueLines(warnings)] : []),
				...(await missingSecretLines(
					port,
					project,
					parsed.data,
					flows,
					name.data,
				)),
			].join("\n");
		}),
		toolDefinition({
			name: TERMINAL_TOOLS.startRun,
			description:
				"Start a run of a saved flow of the project on this computer, or start a failed, stopped or interrupted run again with `again`. Returns the run's id and where the person follows it.",
			inputSchema: {
				type: "object",
				properties: {
					project: projectProperty,
					flow: { type: "string", description: "The flow's name." },
					again: {
						type: "string",
						description:
							"The id of a failed, stopped or interrupted run. It starts again with the newest flow and keeps the finished steps that did not change, so fix the flow first. Leave out `flow` and `inputs`.",
					},
					inputs: {
						type: "object",
						description:
							'The values of the flow\'s inputs, by name. Example: {"issue": "Fix the login"}.',
					},
				},
			},
		}).server(async (args: unknown) => {
			const again = field(args, "again");
			if (typeof again === "string" && again.trim() !== "") {
				const run = await port.startAgain(again.trim());
				return `Started run ${again.trim()} again as run ${run.id} (${run.status}), with the finished steps that did not change. Follow it at ${port.runLink(run.id)}`;
			}
			const flow = field(args, "flow");
			if (typeof flow !== "string" || flow.trim() === "") {
				throw new Error(
					"Give the flow's name in `flow`, or a run's id in `again`.",
				);
			}
			const inputs = inputsOf(field(args, "inputs"));
			const project = await projectOf(args);
			const run = await port.startRun(project.id, flow, inputs);
			return `Started run ${run.id} of "${flow}" (${run.status}). Follow it at ${port.runLink(run.id)}`;
		}),
		...terminalRunTools(port, projectOf, options.now),
		...terminalScheduleTools(port, projectOf),
		...asBridgedTools(knowledgeTools(port, { projectOf })),
	];
}
