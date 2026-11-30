import { messageOf } from "@nightshift/refusal";
import { everyProfileOf, runsAs } from "../../agents";
import { type Flow, type FlowNode, flowSchema, profileOf } from "../../flow";
import type { AgentNode, ProfileRef } from "../../nodes";
import {
	type FlowIssue,
	type ProjectFlowMap,
	validateFlow,
} from "../../validate";
import { missingConnections } from "../nodes";
import { type CliToolRef, programsWithoutLogin } from "./cli-programs";
import { type FolderNeed, folderNeeds } from "./folder";

export type FlowCheck = {
	issues: FlowIssue[];
	validatorError: string | null;
};

export type DraftSchemaIssue = {
	readonly path: readonly PropertyKey[];
	readonly message: string;
};

export type DraftMessages = {
	schemaIssue: (flow: Flow, issue: DraftSchemaIssue) => string;
	missingConnection: (name: string) => string;
	missingProfile: (profile: ProfileRef) => string;
	missingDevice: (deviceId: string, node: FlowNode) => string;
	missingFlowDevice: () => string;
	programWithoutLogin: (program: string, tools: readonly string[]) => string;
	refusesCommands: (node: AgentNode, mode: CommandlessMode) => string;
	needsFolder: (need: FolderNeed, node: FlowNode) => string;
};

export type CommandlessMode = "acceptEdits" | "default";

export type PlaceProfile = {
	id: string;
	permissionMode?: AgentNode["permissionMode"];
};

export type PlaceDevice = {
	deviceId: string;
	profiles?: readonly PlaceProfile[];
};

export type FlowPlace = {
	flows?: ProjectFlowMap;
	name?: string;
	devices?: readonly PlaceDevice[];
	connections?: readonly string[];
	cliTools?: readonly CliToolRef[];
	folder?: boolean;
};

export function checkDraft(
	flow: Flow,
	messages: DraftMessages,
	place: FlowPlace = {},
): FlowCheck {
	const { flows, name, connections, devices, cliTools, folder } = place;
	const issues: FlowIssue[] = [];
	const parsed = flowSchema.safeParse(flow);
	if (!parsed.success) {
		for (const issue of parsed.error.issues) {
			const [scope, index] = issue.path;
			const message = messages.schemaIssue(flow, issue);
			if (scope === "nodes" && typeof index === "number") {
				issues.push({
					severity: "error",
					message,
					nodeId: flow.nodes[index]?.id,
				});
			} else if (scope === "edges" && typeof index === "number") {
				issues.push({
					severity: "error",
					message,
					edgeId: flow.edges[index]?.id,
				});
			} else {
				issues.push({ severity: "error", message });
			}
		}
	}

	if (connections) {
		for (const node of flow.nodes) {
			for (const missing of missingConnections(node, connections)) {
				issues.push({
					severity: "error",
					message: messages.missingConnection(missing),
					nodeId: node.id,
				});
			}
		}
	}

	if (devices) {
		for (const node of flow.nodes) {
			for (const profile of everyProfileOf(node)) {
				if (profileIn(devices, profile) !== undefined) continue;
				issues.push({
					severity: "error",
					message: messages.missingProfile(profile),
					nodeId: node.id,
				});
			}
		}
	}

	for (const node of flow.nodes) {
		if (node.type !== "agent") continue;
		const mode = commandlessMode(node, devices);
		if (mode === null) continue;
		issues.push({
			severity: "warning",
			message: messages.refusesCommands(node, mode),
			nodeId: node.id,
		});
	}

	if (devices) {
		const known = (id: string) =>
			devices.some((device) => device.deviceId === id);
		for (const id of flow.devices ?? []) {
			if (known(id)) continue;
			issues.push({ severity: "error", message: messages.missingFlowDevice() });
		}
		for (const node of flow.nodes) {
			const id = "device" in node ? node.device : undefined;
			if (id === undefined || known(id)) continue;
			issues.push({
				severity: "error",
				message: messages.missingDevice(id, node),
				nodeId: node.id,
			});
		}
	}

	if (cliTools) {
		for (const node of flow.nodes) {
			for (const { program, tools } of programsWithoutLogin(node, cliTools)) {
				issues.push({
					severity: "warning",
					message: messages.programWithoutLogin(program, tools),
					nodeId: node.id,
				});
			}
		}
	}

	let validatorError: string | null = null;
	try {
		issues.push(...validateFlow(flow, flows ? { flows, name } : undefined));
		if (folder === false)
			issues.push(...folderIssues(flow, messages, flows, name));
	} catch (error) {
		validatorError = messageOf(error);
	}
	return { issues, validatorError };
}

function profileIn(
	devices: readonly PlaceDevice[],
	ref: ProfileRef,
): PlaceProfile | "untold" | undefined {
	const device = devices.find((known) => known.deviceId === ref.device);
	if (device && device.profiles === undefined) return "untold";
	return device?.profiles?.find((profile) => profile.id === ref.profile);
}

function folderIssues(
	flow: Flow,
	messages: DraftMessages,
	flows: ProjectFlowMap | undefined,
	name: string | undefined,
): FlowIssue[] {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	return folderNeeds(flow, { flows, name }).flatMap(({ nodeId, need }) => {
		const node = nodes.get(nodeId);
		return node
			? [
					{
						severity: "warning" as const,
						message: messages.needsFolder(need, node),
						nodeId,
					},
				]
			: [];
	});
}

function commandlessMode(
	node: AgentNode,
	devices: readonly PlaceDevice[] | undefined,
): CommandlessMode | null {
	for (const run of runsAs(node)) {
		if (run.type !== "agent") continue;
		const profile = profileOf(run);
		const known =
			devices && profile !== undefined
				? profileIn(devices, profile)
				: undefined;
		const mode =
			run.permissionMode ??
			node.permissionMode ??
			(typeof known === "object" ? known.permissionMode : undefined);
		if (mode === "acceptEdits" || mode === "default") return mode;
	}
	return null;
}

export function isSavable(flow: Flow): boolean {
	return flowSchema.safeParse(flow).success;
}
