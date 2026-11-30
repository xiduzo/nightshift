import type { Permissions } from "@nightshift/auth";
import {
	type AgentChoice,
	suffixedName,
	withAgentProfiles,
} from "@nightshift/flows";
import type { Access } from "../../../access";
import { type Actor, personOf } from "../../../contract";
import type { ProjectFlows } from "../../store";
import { importedFlow, namesOf, type SavedFlow } from "../domain/flow-files";
import type { FlowUsage, SpaceProjects } from "./ports";

const SAVES_FLOWS: Permissions = { flow: ["save"] };

export type ImportFlowPorts = {
	access: Pick<Access, "openSpace">;
	projects: SpaceProjects;
	flows: Pick<ProjectFlows, "flows" | "save">;
	usage?: FlowUsage | undefined;
};

export const importFlow =
	(ports: ImportFlowPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
			json: string;
			agents?: readonly AgentChoice[];
		},
	): Promise<SavedFlow> => {
		const { spaceId, projectId } = request;
		const personId = personOf(actor) ?? undefined;
		await ports.access.openSpace(actor, {
			spaceId: request.spaceId,
			need: SAVES_FLOWS,
		});
		await ports.projects.inSpace(projectId, spaceId);
		const flow = withAgentProfiles(
			importedFlow(request.json),
			request.agents ?? [],
		);
		const free = suffixedName(
			request.name,
			namesOf(await ports.flows.flows(projectId)),
		);
		const issues = await ports.flows.save(projectId, free, flow, {
			kind: "import",
			personId,
		});
		ports.usage?.note({ kind: "flow-created", from: "import" });
		return { name: free, issues };
	};
