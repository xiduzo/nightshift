import type { Permissions } from "@nightshift/auth";
import type { Schedule, ScheduleIssue } from "@nightshift/flows";
import type { Access } from "../../access";
import { type Actor, NotOnThisComputer } from "../../contract";
import type { UsageNotes } from "../../usage";
import { withTimeZone } from "../domain/saved-schedules";
import type { ScheduledProjects, ScheduleOffers, ScheduleStore } from "./ports";

const SAVES_SCHEDULES: Permissions = { schedule: ["save"] };

export type SaveSchedulesPorts = {
	access: Pick<Access, "openSpace">;
	projects: Pick<ScheduledProjects, "inSpace">;
	offers: ScheduleOffers;
	store: Pick<ScheduleStore, "flows" | "save">;
	usage?: UsageNotes;
};

export type SaveSchedules = {
	spaceId: string;
	projectId: string;
	schedules: readonly Schedule[];
	timeZone?: string;
};

export const saveSchedules =
	(ports: SaveSchedulesPorts) =>
	async (actor: Actor, request: SaveSchedules): Promise<ScheduleIssue[]> => {
		const { access, projects, offers, store, usage } = ports;
		const { spaceId, projectId, schedules, timeZone } = request;

		await access.openSpace(actor, { spaceId, need: SAVES_SCHEDULES });
		const project = await projects.inSpace(projectId, spaceId);
		if (project.hasFolder && !project.clonedHere) {
			throw new NotOnThisComputer();
		}
		const written = await offers.schedulesWithOffers(
			{ id: projectId, flows: () => store.flows(projectId) },
			spaceId,
			actor,
			timeZone ? withTimeZone(schedules, timeZone) : schedules,
		);
		const issues = await store.save(projectId, written);
		for (const schedule of written) {
			usage?.note({
				kind: "schedule-changed",
				enabled: schedule.enabled,
				webhook: schedule.webhook !== undefined,
				scorePullRequests: schedule.scorePullRequests === true,
			});
		}
		return issues;
	};
