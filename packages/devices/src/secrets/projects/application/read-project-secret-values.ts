import { Refusal } from "@nightshift/refusal";
import type { HostCalls } from "../../calls";
import type { ProjectSecretStore, SpaceSecretStore } from "../../kept";
import {
	keptStepValues,
	NOT_YOUR_STEP,
	type StepAt,
} from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces } from "./ports";

export type ReadProjectSecretValuesPorts = {
	spaces: KeeperSpaces;
	places: Pick<EnginePlaces, "runPlace">;
	store: Pick<ProjectSecretStore, "values">;
	spaceStore: Pick<SpaceSecretStore, "values">;
	calls: Pick<HostCalls, "ask">;
	deadlineMs: number;
};

export type ReadProjectSecretValues = {
	step: StepAt;
	names?: readonly string[] | undefined;
};

export const readProjectSecretValues =
	(ports: ReadProjectSecretValuesPorts) =>
	async (request: ReadProjectSecretValues): Promise<Record<string, string>> => {
		const { step, names } = request;
		if (names?.length === 0) return {};
		const hostId = await ports.spaces.hostOf(step.spaceId);
		if (hostId === null) {
			const row = await ports.places.runPlace(step.runId);
			if (row?.spaceId !== step.spaceId || row.projectId !== step.projectId) {
				throw new Refusal("forbidden", NOT_YOUR_STEP);
			}
			return keptStepValues(
				{
					project: (projectId, asked) => ports.store.values(projectId, asked),
					space: (spaceId, asked) => ports.spaceStore.values(spaceId, asked),
				},
				step,
				names,
			);
		}
		return ports.calls.ask(
			hostId,
			(client) =>
				client.projectSecrets.values({
					...step,
					...(names ? { names: [...names] } : {}),
				}),
			{
				deadlineMs: ports.deadlineMs,
			},
		);
	};
