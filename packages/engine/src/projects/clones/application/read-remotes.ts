import {
	defineProject,
	normaliseRemote,
	type ProjectStore,
	type Repos,
	type SpaceProjects,
} from "../../keep";

export type ReadRemotesPorts = {
	store: Pick<ProjectStore, "here" | "byRemote">;
	spaceProjects: Pick<SpaceProjects, "define">;
	repos: Pick<Repos, "origin">;
};

export const readRemotes =
	(ports: ReadRemotesPorts) => async (): Promise<void> => {
		for (const row of await ports.store.here({ withoutRemote: true })) {
			const url = await ports.repos.origin(row.repoPath).catch(() => null);
			const remote = url === null ? null : normaliseRemote(url);
			if (remote === null) continue;
			if (await ports.store.byRemote(remote)) continue;
			await defineProject(
				(r, change) => ports.spaceProjects.define(r, change),
				row,
				{ remote },
			);
		}
	};
