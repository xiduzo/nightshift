import type { Schedule } from "@nightshift/flows";
import type { Access } from "../../access";
import type { Actor } from "../../contract";
import type { ScheduledProjects, ScheduleStore } from "./ports";

export type ReadSchedulesPorts = {
	access: Pick<Access, "openSpace">;
	projects: Pick<ScheduledProjects, "inSpace">;
	store: Pick<ScheduleStore, "list">;
};

export type ReadSchedules = { spaceId: string; projectId: string };

export const readSchedules =
	(ports: ReadSchedulesPorts) =>
	async (actor: Actor, request: ReadSchedules): Promise<Schedule[]> => {
		const { spaceId, projectId } = request;
		await ports.access.openSpace(actor, { spaceId });
		await ports.projects.inSpace(projectId, spaceId);
		const { schedules } = await ports.store.list(projectId, {
			validate: false,
		});
		return schedules;
	};
