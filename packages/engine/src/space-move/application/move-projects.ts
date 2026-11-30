import type { Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { RowBatch } from "../../contract";
import type { ProjectFlows } from "../../flows";
import {
	groupBySpace,
	type MovedProjects,
	type ProjectsMove,
} from "../domain/move";
import type {
	MoveHolds,
	MoveRows,
	MoveStore,
	ProjectsMovedHook,
	Reread,
	SpaceEntries,
	ThisWalker,
} from "./ports";

export type MoveProjectsPorts = {
	holds: Pick<MoveHolds, "holdStarts" | "holdSchedules">;
	walker: ThisWalker;
	moveStore: Pick<
		MoveStore,
		"runIds" | "projectRows" | "batchOf" | "emptied" | "commit"
	>;
	movedSchedules: Pick<ProjectFlows, "schedules" | "saveSchedules">;
	spaceEntries: Pick<SpaceEntries, "move">;
	moveRows: readonly MoveRows[];
	reread: Reread;
	projectsMoved: ProjectsMovedHook;
};

async function editSchedules(
	schedules: Pick<ProjectFlows, "schedules" | "saveSchedules">,
	projectIds: readonly string[],
	edit: (schedule: Schedule, projectId: string) => Schedule,
): Promise<number> {
	let changed = 0;
	for (const projectId of projectIds) {
		const read = await schedules
			.schedules(projectId, { validate: false })
			.catch((error: unknown) => {
				if (error instanceof Refusal && error.kind === "not-found") {
					return null;
				}
				throw error;
			});
		if (!read) continue;
		const edited = read.schedules.map((s) => edit(s, projectId));
		const count = edited.filter((s, i) => s !== read.schedules[i]).length;
		if (count === 0) continue;
		await schedules.saveSchedules(projectId, edited);
		changed += count;
	}
	return changed;
}

export const moveProjects =
	(ports: MoveProjectsPorts) =>
	async (request: ProjectsMove): Promise<MovedProjects> => {
		const { from } = request;
		const releaseSchedules = await ports.holds.holdSchedules();
		let releaseStarts = () => {};
		try {
			releaseStarts = await ports.holds.holdStarts(from);
			const plan = await request.plan();
			const walker = await ports.walker.walkerId();
			const personMap = plan.personMap ?? {};
			const sources = Object.keys(plan.projects);
			const groups: {
				to: string;
				map: Record<string, string>;
				runIds: string[];
			}[] = [];
			for (const { to, map } of groupBySpace(plan.projects)) {
				const runIds = await ports.moveStore.runIds(
					from,
					Object.keys(map),
					plan.ownRunsOnly ? walker : undefined,
				);
				groups.push({ to, map, runIds });
			}
			const rows = await ports.moveStore.projectRows(sources);

			const schedules = plan.schedule
				? await editSchedules(ports.movedSchedules, sources, plan.schedule)
				: 0;
			const moved: MovedProjects = {
				projects: sources,
				runIds: groups.flatMap((g) => g.runIds),
				schedules,
			};

			const batches: RowBatch[] = [];
			for (const { to, map, runIds } of groups) {
				batches.push(
					await ports.moveStore.batchOf({
						from,
						to,
						projectMap: map,
						personMap,
						...(plan.renumber ? { walkerId: walker } : {}),
						...(plan.ownRunsOnly ? { runsOf: walker } : {}),
					}),
				);
				if (runIds.length === 0) continue;
				for (const rowsOf of ports.moveRows) {
					batches.push(await rowsOf({ from, to, runIds, personMap }));
				}
			}
			batches.push((await request.statements?.(moved)) ?? []);
			if (plan.empties) batches.push(ports.moveStore.emptied(from));
			await ports.moveStore.commit(batches);
			ports.reread.reread(moved.runIds);

			if (sources.length > 0) {
				await ports.spaceEntries.move({
					from,
					projects: plan.projects,
					rows,
					...(plan.ownRunsOnly ? { onlyDevice: walker } : {}),
				});
				await ports.projectsMoved
					.moved?.({ from, projects: plan.projects })
					.catch((error) => {
						console.warn(
							"What follows the moved projects did not move:",
							error,
						);
					});
			}
			return moved;
		} finally {
			releaseStarts();
			releaseSchedules();
		}
	};
