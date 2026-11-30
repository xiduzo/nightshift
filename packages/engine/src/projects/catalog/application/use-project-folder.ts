import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import {
	asProjects,
	cloneHere,
	NO_FOLDER,
	normaliseRemote,
	PROJECT_NOT_FOUND,
	type Project,
	type ProjectDirectory,
	type ProjectLog,
	type ProjectStore,
	type Repos,
	type SpaceProjects,
	type ThisDevice,
} from "../../keep";
import { folderTaken, noActiveRun, otherRepository } from "../domain/words";
import type { HostRelay, ProjectRuns } from "./ports";

const ADD_PROJECTS: Permissions = { project: ["add"] };

export type UseProjectFolderPorts = {
	access: Pick<Access, "openSpace">;
	store: Pick<ProjectStore, "find" | "row" | "here" | "cloneRow">;
	spaceProjects: Pick<SpaceProjects, "recordCloneHere" | "clones">;
	projectLog: Pick<ProjectLog, "append">;
	thisDevice: ThisDevice;
	repos: Pick<Repos, "topLevel" | "origin">;
	directory: Pick<ProjectDirectory, "names">;
	relay?: HostRelay;
	runs: Pick<ProjectRuns, "runIds" | "isActive">;
};

export type UseProjectFolder = {
	spaceId: string;
	projectId: string;
	repoPath: string;
};

export const useProjectFolder =
	(ports: UseProjectFolderPorts) =>
	async (actor: Actor, request: UseProjectFolder): Promise<Project> => {
		const { spaceId, projectId } = request;
		await ports.access.openSpace(actor, { spaceId, need: ADD_PROJECTS });
		const { store } = ports;
		const current = await store.find(projectId, spaceId);
		if (!current) throw new Refusal("not-found", PROJECT_NOT_FOUND);
		if (current.repoPath !== null) {
			await noActiveRun(ports.runs, projectId, "change its folder");
		}

		const row = await store.row(projectId);
		if (!row) throw new Refusal("not-found", PROJECT_NOT_FOUND);
		if (row.removedAt !== null || row.spaceId !== spaceId) {
			throw new Refusal("not-found", PROJECT_NOT_FOUND);
		}
		if (!row.folder) throw new Refusal("conflict", NO_FOLDER);
		const path = await ports.repos.topLevel(request.repoPath);
		const deviceId = await ports.thisDevice.deviceId();
		const [taken] = await store.here({ path });
		const used = { ...row, repoPath: path };
		if (taken?.id !== projectId) {
			if (taken) throw new Refusal("conflict", folderTaken(taken.name));
			const url = await ports.repos.origin(path);
			const remote = url === null ? null : normaliseRemote(url);
			if (remote?.toLowerCase() !== row.remote?.toLowerCase()) {
				throw new Refusal("invalid", otherRepository(row.remote));
			}
			const [here] = await store.here({ projectId });
			await cloneHere(
				{
					names: (ids) => ports.directory.names(ids),
					recordCloneHere: ports.spaceProjects.recordCloneHere,
					relay: ports.relay,
					cloneRow: store.cloneRow,
					append: (fact, before) => ports.projectLog.append(fact, before),
				},
				{ spaceId, projectId, deviceId, path },
				Boolean(here),
			);
		}

		const [project] = await asProjects(
			{
				clones: (id, ids) => ports.spaceProjects.clones(id, ids),
				deviceId: () => ports.thisDevice.deviceId(),
			},
			spaceId,
			[used],
		);
		if (!project) throw new Error("Could not use the folder.");
		return project;
	};
