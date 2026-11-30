import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import {
	asProjects,
	cloneHere,
	createProject,
	HOSTED_ELSEWHERE,
	type NewIds,
	normaliseRemote,
	ownSpace,
	PROJECT_NOT_FOUND,
	type Project,
	type ProjectDirectory,
	type ProjectLog,
	type ProjectRecord,
	type ProjectStore,
	type Repos,
	recordCloneHere,
	restoreProject,
	type SpaceHolds,
	type SpaceProjects,
	type ThisDevice,
} from "../../keep";
import { alreadyHere, folderName, HOSTED_NEEDS_REMOTE } from "../domain/words";
import type { HostRelay } from "./ports";

const ADD_PROJECTS: Permissions = { project: ["add"] };

export type AddProjectPorts = {
	access: Pick<Access, "openSpace">;
	store: Pick<
		ProjectStore,
		"here" | "byRemote" | "row" | "keepHosted" | "addClone" | "cloneRow"
	>;
	spaceProjects: Pick<
		SpaceProjects,
		"define" | "create" | "recordCloneHere" | "clones"
	>;
	projectLog: ProjectLog;
	thisDevice: ThisDevice;
	repos: Pick<Repos, "topLevel" | "origin" | "exists">;
	directory: ProjectDirectory;
	relay?: HostRelay;
	spaceHolds: SpaceHolds;
	ids: NewIds;
};

export type AddProject = { spaceId: string; repoPath: string; name?: string };

export const addProject =
	(ports: AddProjectPorts) =>
	async (actor: Actor, request: AddProject): Promise<Project> => {
		await ports.access.openSpace(actor, {
			spaceId: request.spaceId,
			need: ADD_PROJECTS,
		});
		const folder = await readFolder(ports, request.repoPath);
		const add = () => addFolder(ports, request, folder);
		const row = (await ports.directory.hostedElsewhere(request.spaceId))
			? await add()
			: await ports.spaceHolds.unlessHeld(request.spaceId, add);
		const [added] = await asProjects(
			{
				clones: (spaceId, ids) => ports.spaceProjects.clones(spaceId, ids),
				deviceId: () => ports.thisDevice.deviceId(),
			},
			request.spaceId,
			[row],
		);
		if (!added) throw new Error("Could not add the project.");
		return added;
	};

async function readFolder(ports: AddProjectPorts, repoPath: string) {
	const path = await ports.repos.topLevel(repoPath);
	const url = await ports.repos.origin(path);
	return { path, remote: url === null ? null : normaliseRemote(url) };
}

async function addFolder(
	ports: AddProjectPorts,
	request: AddProject,
	{ path, remote }: { path: string; remote: string | null },
) {
	const { spaceId } = request;
	const { store, spaceProjects, projectLog } = ports;
	const restore = <T extends ProjectRecord>(row: T) =>
		restoreProject(row, {
			define: (r, change) => spaceProjects.define(r, change),
			append: (fact) => projectLog.append(fact),
		});
	const recordSteps = {
		names: (ids: readonly string[]) => ports.directory.names(ids),
		recordCloneHere: spaceProjects.recordCloneHere,
		relay: ports.relay,
	};

	const deviceId = await ports.thisDevice.deviceId();
	const [here] = await store.here({ path });
	if (here) return restore(ownSpace(here, spaceId));

	const found = remote ? await store.byRemote(remote) : null;
	if (found) ownSpace(found, spaceId);
	const onHost =
		remote !== null &&
		(!found || found.removedAt !== null) &&
		(await ports.directory.hostedElsewhere(spaceId));
	const known = onHost
		? await addOnHost(ports, spaceId, {
				name: folderName(path, request.name),
				remote,
			})
		: found;
	if (known) {
		ownSpace(known, spaceId);
		const [elsewhere] = await store.here({ projectId: known.id });
		if (
			elsewhere &&
			(found?.removedAt ?? null) === null &&
			ports.repos.exists(elsewhere.repoPath)
		) {
			throw new Refusal("conflict", alreadyHere(elsewhere.repoPath));
		}
		await cloneHere(
			{
				...recordSteps,
				cloneRow: store.cloneRow,
				append: (fact, before) => projectLog.append(fact, before),
			},
			{ spaceId, projectId: known.id, deviceId, path },
			Boolean(elsewhere),
		);
		return restore({ ...known, repoPath: path });
	}

	const id = ports.ids.projectId();
	const name = folderName(path, request.name);
	const row = await createProject(
		{ create: spaceProjects.create, row: store.row },
		{
			spaceId,
			projectId: id,
			entry: { name, remote, folder: true },
			onHost: HOSTED_NEEDS_REMOTE,
		},
	);
	await store.addClone({ spaceId, projectId: id, deviceId, path });
	await recordCloneHere(recordSteps, { spaceId, projectId: id, deviceId });
	await projectLog.append({
		type: "ProjectAdded",
		payload: { projectId: id, name, repoPath: path, remote },
	});
	return { ...row, repoPath: path };
}

async function addOnHost(
	ports: AddProjectPorts,
	spaceId: string,
	input: { name: string; remote: string },
): Promise<ProjectRecord> {
	if (!ports.relay) throw new Refusal("conflict", HOSTED_ELSEWHERE);
	const { projectId } = await ports.relay.addProject({ spaceId, ...input });
	await ports.store.keepHosted({ id: projectId, spaceId, ...input });
	const row = await ports.store.row(projectId);
	if (!row) throw new Refusal("not-found", PROJECT_NOT_FOUND);
	return row;
}
