import type { ProjectRef } from "../../../contract";
import {
	type KnownSecrets,
	type ProjectSecrets,
	type Reach,
	reachProjects,
} from "../../scopes";
import type { listSecretValues } from "./list-secret-values";

export type ListExportValuesPorts = {
	projects: Reach<Pick<ProjectSecrets, "kept">>;
	known: Pick<KnownSecrets, "warnOnce">;
	secretValues: ReturnType<typeof listSecretValues>;
};

export type ListExportValues = { project: ProjectRef };

export const listExportValues =
	(ports: ListExportValuesPorts) =>
	async ({ project }: ListExportValues): Promise<string[]> => {
		const values = await ports.secretValues({});
		if (ports.projects === undefined) return values;
		try {
			return [
				...new Set([
					...values,
					...(await reachProjects(ports.projects).kept(project)),
				]),
			];
		} catch (error) {
			ports.known.warnOnce("read", error, "Project");
			return values;
		}
	};
