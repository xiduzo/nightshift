import type { Context } from "@nightshift/api/context";
import type { Database } from "@nightshift/db";
import { createFlowDocuments, createSpaceDocuments } from "@nightshift/engine";
import {
	createCloneTracker,
	wireCopies,
	wireKeep,
	wireSetup,
} from "@nightshift/engine/projects";
import type { SettingsStore } from "@nightshift/engine/settings";
import {
	canChooseFolder,
	chooseFolder,
	type HotRegistry,
	type HotSlots,
} from "./runtime";

type SpaceDocumentsDeps = Parameters<typeof createSpaceDocuments>[0];
type CopiesDeps = Parameters<typeof wireCopies>[0];
type Settings = SettingsStore;

export function wireDaemonProjects(deps: {
	db: Database;
	documents: SpaceDocumentsDeps["documents"];
	directory: SpaceDocumentsDeps["directory"];
	selfId: () => Promise<string>;
	projectsChanged: (spaceId: string) => void;
}) {
	const { db, documents } = deps;
	const spaces = createSpaceDocuments({
		db,
		directory: deps.directory,
		documents,
		onProjected: (spaceId) => deps.projectsChanged(spaceId),
	});
	const { store } = wireKeep({
		db,
		documents: spaces,
		thisDevice: { deviceId: deps.selfId },
	});
	return {
		spaces,
		flows: createFlowDocuments({ db, documents }),
		clonePath: (projectId: string, spaceId?: string) =>
			store.clonePath(projectId, spaceId),
		withoutFolder: (projectId: string) => store.withoutFolder(projectId),
	};
}

export async function wireProjectCopies(deps: {
	computerAccess: CopiesDeps["computerAccess"];
	slots: Pick<HotSlots<HotRegistry>, "keep" | "replace">;
	dataDir: string;
	spaceIds: CopiesDeps["spaceIds"];
	space: CopiesDeps["space"];
	settings: Settings;
	usage: CopiesDeps["usage"];
}): Promise<Context["projectSetup"]> {
	const { slots, settings, computerAccess } = deps;
	const setup = wireSetup({ computerAccess });
	const tracker = await slots.keep("nightshiftCloneTracker", () =>
		createCloneTracker(),
	);
	const { gitHub, copies } = wireCopies({
		computerAccess,
		dataDir: deps.dataDir,
		tracker,
		spaceIds: deps.spaceIds,
		space: deps.space,
		enabled: () => {
			const current = settings.current();
			return current.host && current.copyProjects;
		},
		...(deps.usage ? { usage: deps.usage } : {}),
	});
	const projectCopies = await slots.replace(
		"nightshiftProjectCopies",
		() => copies,
		(before) => before.stop(),
	);
	projectCopies.start();
	return {
		check: (path) => setup.check(path),
		setUpGit: (input) => setup.setUpGit(input),
		installGit: (actor) => setup.installGit(actor),
		chooseFolder: (prompt) => chooseFolder(prompt),
		folderPicker: canChooseFolder(),
		gitHub,
		copies: projectCopies,
	};
}
