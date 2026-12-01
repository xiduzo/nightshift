import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import {
	fillingFlowsOf,
	type KnowledgeSync,
	LAST_RUNS,
	NAMES_WAIT_MS,
	namesOthers,
	savedSchedules,
} from "../domain/syncs";
import type { SourcesSpace, Wait } from "./ports";

export type ListFillingFlowsPorts = {
	access: Pick<Access, "openSpace">;
	space: Pick<
		SourcesSpace,
		"flows" | "listSchedules" | "listRuns" | "listDevices"
	>;
	device: { id: string; name: string };
	wait: Wait;
	now: () => number;
};

export type ListFillingFlows = { spaceId: string; projectId: string };

export const listFillingFlows =
	(ports: ListFillingFlowsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId }: ListFillingFlows,
	): Promise<{
		syncs: KnowledgeSync[];
		reviews: string[];
	}> => {
		await ports.access.openSpace(actor, { spaceId });
		const { space, device } = ports;
		const now = ports.now();
		const flows = await space.flows.map(projectId);
		const [schedules, runs, names] = await Promise.all([
			savedSchedules(() => space.listSchedules(projectId)),
			space.listRuns({ projectId, limit: LAST_RUNS }),
			(async () => {
				const names = new Map([[device.id, device.name]]);
				if (!namesOthers(flows, device.id)) return names;
				const devices = await Promise.race([
					space.listDevices(projectId).catch(() => []),
					ports.wait.wait(NAMES_WAIT_MS).then(() => []),
				]);
				for (const { deviceId, name } of devices) names.set(deviceId, name);
				names.set(device.id, device.name);
				return names;
			})(),
		]);
		return fillingFlowsOf({
			flows,
			schedules,
			runs,
			names,
			here: device.id,
			now,
		});
	};
