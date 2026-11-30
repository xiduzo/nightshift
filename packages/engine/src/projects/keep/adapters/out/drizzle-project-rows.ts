import type { Database } from "@nightshift/db";
import { clone, project, run } from "@nightshift/db/schema";
import { instant, instantOrNull } from "@nightshift/time";
import { and, eq, exists, inArray, or } from "drizzle-orm";
import type { MovingProject } from "../../domain/project";

const movingColumns = {
	id: project.id,
	spaceId: project.spaceId,
	name: project.name,
	remote: project.remote,
	folder: project.folder,
	createdAt: project.createdAt,
	removedAt: project.removedAt,
};

function moving(row: {
	id: string;
	spaceId: string;
	name: string;
	remote: string | null;
	folder: boolean;
	createdAt: Date;
	removedAt: Date | null;
}): MovingProject {
	return {
		...row,
		createdAt: instant(row.createdAt),
		removedAt: instantOrNull(row.removedAt),
	};
}

export async function projectRowsOf(
	db: Database,
	input: { ids?: readonly string[]; remotes?: readonly string[] },
): Promise<MovingProject[]> {
	const ids = [...(input.ids ?? [])];
	const remotes = [...(input.remotes ?? [])];
	if (ids.length === 0 && remotes.length === 0) return [];
	const rows = await db
		.select(movingColumns)
		.from(project)
		.where(
			or(
				ids.length > 0 ? inArray(project.id, ids) : undefined,
				remotes.length > 0 ? inArray(project.remote, remotes) : undefined,
			),
		);
	return rows.map(moving);
}

export async function spaceProjectRows(
	db: Database,
	spaceId: string,
	deviceId: string,
): Promise<(MovingProject & { clone: boolean; walked: boolean })[]> {
	const walked = exists(
		db
			.select({ id: run.id })
			.from(run)
			.where(
				and(
					eq(run.projectId, project.id),
					eq(run.spaceId, spaceId),
					eq(run.walkerId, deviceId),
				),
			),
	);
	const rows = await db
		.select({ ...movingColumns, cloneId: clone.id, walked })
		.from(project)
		.leftJoin(
			clone,
			and(eq(clone.projectId, project.id), eq(clone.deviceId, deviceId)),
		)
		.where(eq(project.spaceId, spaceId))
		.orderBy(project.createdAt, project.id);
	return rows.map(({ cloneId, walked, ...row }) => ({
		...moving(row),
		clone: cloneId !== null,
		walked: Boolean(walked),
	}));
}
