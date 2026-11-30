import type { Schedule } from "@nightshift/flows";
import type { RowBatch } from "../../contract";

export type ProjectTarget = { spaceId: string; projectId: string };

export type ProjectsMovePlan = {
	projects: Readonly<Record<string, ProjectTarget>>;
	personMap?: Readonly<Record<string, string>>;
	renumber?: boolean;
	ownRunsOnly?: boolean;
	empties?: boolean;
	schedule?(schedule: Schedule, projectId: string): Schedule;
};

export type ProjectsMove = {
	from: string;
	plan(): Promise<ProjectsMovePlan>;
	statements?(moved: MovedProjects): RowBatch | Promise<RowBatch>;
};

export type MovedProjects = {
	projects: string[];
	runIds: string[];
	schedules: number;
};

export type ProjectsMoved = {
	from: string;
	projects: Readonly<Record<string, ProjectTarget>>;
};

export type MovedRuns = {
	from: string;
	to: string;
	runIds: readonly string[];
	personMap: Readonly<Record<string, string>>;
};

export type RowMove = {
	from: string;
	to: string;
	projectMap: Readonly<Record<string, string>>;
	personMap?: Readonly<Record<string, string>>;
	walkerId?: string;
	runsOf?: string;
};

export type ProjectRow = {
	id: string;
	spaceId: string;
	name: string;
	remote: string | null;
	folder: boolean;
	createdAt: Date;
	removedAt: Date | null;
};

export type MoveGroup = { to: string; map: Record<string, string> };

export function groupBySpace(
	projects: Readonly<Record<string, ProjectTarget>>,
): MoveGroup[] {
	const bySpace = new Map<string, Record<string, string>>();
	for (const [source, target] of Object.entries(projects)) {
		bySpace.set(target.spaceId, {
			...bySpace.get(target.spaceId),
			[source]: target.projectId,
		});
	}
	return [...bySpace].map(([to, map]) => ({ to, map }));
}

export const STILL_RUNNING =
	"A run of this project is still running. Stop it to move the project.";
