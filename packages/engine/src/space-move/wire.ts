import type { Database } from "@nightshift/db";
import type { Access } from "../access";
import type { SpaceDocuments } from "../documents";
import type { ProjectFlows } from "../flows";
import { drizzleMoveStore } from "./adapters/out/drizzle-move-store";
import { yjsSpaceEntries } from "./adapters/out/yjs-space-entries";
import { forgetSpace } from "./application/forget-space";
import { moveProject } from "./application/move-project";
import { moveProjects } from "./application/move-projects";
import type {
	MoveHolds,
	MoveLog,
	MoveRows,
	ProjectLookup,
	ProjectRuns,
	ProjectsMovedHook,
	Reread,
	ThisWalker,
} from "./application/ports";

export type SpaceMoveDeps = {
	db: Database;
	access: Pick<Access, "openSpace">;
	documents: Pick<SpaceDocuments, "open" | "remove">;
	holds: MoveHolds;
	walker: ThisWalker;
	movedSchedules: Pick<ProjectFlows, "schedules" | "saveSchedules">;
	moveRows: readonly MoveRows[];
	reread: Reread;
	projectsMoved: ProjectsMovedHook;
	projectLookup: ProjectLookup;
	projectRuns: ProjectRuns;
	moveLog: MoveLog;
};

export type SpaceMove = {
	moveProjects: ReturnType<typeof moveProjects>;
	moveProject: ReturnType<typeof moveProject>;
	forgetSpace: ReturnType<typeof forgetSpace>;
};

export function wireSpaceMove(deps: SpaceMoveDeps): SpaceMove {
	const ports = {
		...deps,
		moveStore: drizzleMoveStore(deps.db),
		spaceEntries: yjsSpaceEntries(deps.documents),
	};
	return {
		moveProjects: moveProjects(ports),
		moveProject: moveProject(ports),
		forgetSpace: forgetSpace(ports),
	};
}
