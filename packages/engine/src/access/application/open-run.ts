import type { Permissions, RoleRefusal } from "@nightshift/auth";
import type { Actor } from "../../contract";
import type { RunRow } from "../../log";
import { RunNotFound } from "../domain/refusals";
import type { RunRecords, SpaceMembers } from "./ports";

export type RunRecord = RunRow;

export type OpenRunPorts = {
	runs: RunRecords;
	members: Pick<SpaceMembers, "may">;
	RoleRefusal: typeof RoleRefusal;
};

export type OpenRun = {
	runId: string;
	spaceId?: string;
	need?: Permissions;
};

export type OpenedRun = { run: RunRecord; walkedHere: boolean };

export const openRun =
	(ports: OpenRunPorts) =>
	async (actor: Actor, request: OpenRun): Promise<OpenedRun> => {
		const { runs, members } = ports;
		const run = await runs.find(request.runId);
		if (
			!run ||
			(request.spaceId !== undefined && run.spaceId !== request.spaceId)
		) {
			throw new RunNotFound();
		}
		if ("personId" in actor) {
			const may = await members.may(run.spaceId, actor, request.need ?? {});
			if (may === "not-a-member") throw new RunNotFound();
			if (may === "no") throw new ports.RoleRefusal();
		}
		return { run, walkedHere: await runs.walkedHere(run) };
	};
