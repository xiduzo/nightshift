import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { type SourceRun, sourceNamed } from "../domain/syncs";
import type { SourcesSpace } from "./ports";

const CHANGES_KNOWLEDGE: Permissions = { run: ["start"] };

export type SyncKnowledgeSourcePorts<Run extends SourceRun> = {
	access: Pick<Access, "openSpace">;
	space: Pick<SourcesSpace<Run>, "flows" | "startRun">;
};

export type SyncKnowledgeSource = {
	spaceId: string;
	projectId: string;
	name: string;
	startedBy: string;
};

export const syncKnowledgeSource =
	<Run extends SourceRun>(ports: SyncKnowledgeSourcePorts<Run>) =>
	async (
		actor: Actor,
		{ spaceId, projectId, name, startedBy }: SyncKnowledgeSource,
	): Promise<Run> => {
		await ports.access.openSpace(actor, { spaceId, need: CHANGES_KNOWLEDGE });
		sourceNamed(await ports.space.flows.map(projectId), name);
		return ports.space.startRun({ projectId, flowName: name, startedBy });
	};
