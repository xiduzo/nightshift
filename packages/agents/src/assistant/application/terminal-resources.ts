import type {
	Flow,
	FlowIssue,
	FlowPlace,
	JsonValue,
	ProjectFlowMap,
} from "@nightshift/flows";
import type { KnowledgePort } from "../../knowledge";
import type {
	AuthoringCliTool,
	AuthoringProfile,
	AuthoringSkill,
	AuthoringToolInfo,
} from "../domain/authoring";
import type { TerminalRunPort } from "../domain/terminal-runs";
import type { TerminalSchedulePort } from "../domain/terminal-schedules";
import {
	chooseProject,
	type KnowledgeResource,
	knowledgeResourceRow,
	mimeOfKnowledgePath,
	parseKnowledgeUri,
	type TerminalProject,
} from "../terminal";

const READ_BYTES = 1024 * 1024;

export type TerminalPort = TerminalRunPort &
	TerminalSchedulePort &
	KnowledgePort & {
		knowledgeFiles(
			projectId: string,
		): Promise<{ path: string; size: number }[]>;
		projects(): Promise<TerminalProject[]>;
		flows(projectId: string): Promise<ProjectFlowMap>;
		profiles(projectId: string): Promise<AuthoringProfile[]>;
		tools(): Promise<{
			clis: AuthoringCliTool[];
			connections: AuthoringToolInfo[];
		}>;
		skills(projectId: string): Promise<AuthoringSkill[]>;
		place(projectId: string, name?: string): Promise<FlowPlace>;
		saveFlow(projectId: string, name: string, flow: Flow): Promise<FlowIssue[]>;
		startRun(
			projectId: string,
			flowName: string,
			inputs: Record<string, JsonValue>,
		): Promise<{ id: string; status: string }>;
		startAgain(runId: string): Promise<{ id: string; status: string }>;
		secretNames(projectId: string): Promise<ReadonlySet<string> | null>;
		flowLink(projectId: string, name: string): string;
	};

export type KnowledgeResourcePort = Pick<KnowledgePort, "readKnowledge"> & {
	projects(): Promise<TerminalProject[]>;
	knowledgeFiles(projectId: string): Promise<{ path: string; size: number }[]>;
};

type KnowledgeResources = {
	list(): Promise<KnowledgeResource[]>;
	read(uri: string): Promise<{ text: string; mimeType: string } | null>;
};

export const terminalResources = (
	port: KnowledgeResourcePort,
	options: { project?: string | null; folder?: string | null } = {},
): KnowledgeResources => ({
	async list() {
		const projects = await port.projects();
		const choice = chooseProject(
			projects,
			options.project?.trim() || null,
			options.folder ?? null,
		);
		const listed = choice.kind === "found" ? [choice.project] : projects;
		const out: KnowledgeResource[] = [];
		for (const project of listed) {
			for (const file of await port.knowledgeFiles(project.id)) {
				out.push(knowledgeResourceRow(project.id, project.name, file));
			}
		}
		return out;
	},
	async read(uri) {
		const at = parseKnowledgeUri(uri);
		if (!at) return null;
		const file = await port.readKnowledge(at.projectId, at.path, READ_BYTES);
		return file
			? { text: file.text, mimeType: mimeOfKnowledgePath(file.path) }
			: null;
	},
});
