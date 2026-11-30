import type { Permissions } from "@nightshift/auth";
import type { Flow, FlowIssue } from "@nightshift/flows";
import type { Access } from "../../../access";
import { type Actor, personOf } from "../../../contract";
import type { ProjectFlows } from "../../store";
import type { FlowUsage, SpaceProjects } from "./ports";

const SAVES_FLOWS: Permissions = { flow: ["save"] };

export type SaveFlowPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	flows: Pick<ProjectFlows, "flows" | "save">;
	usage?: FlowUsage;
};

export const saveFlow =
	(ports: SaveFlowPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
			flow: Flow;
		},
	): Promise<FlowIssue[]> => {
		const { projectId, name } = request;
		await ports.access.openSpace(actor, {
			spaceId: request.spaceId,
			need: SAVES_FLOWS,
		});
		await ports.projects.inSpace(projectId, request.spaceId);
		const existed = Object.hasOwn(await ports.flows.flows(projectId), name);
		const issues = await ports.flows.save(projectId, name, request.flow, {
			personId: personOf(actor) ?? undefined,
		});
		if (!existed) ports.usage?.note({ kind: "flow-created", from: "blank" });
		return issues;
	};
