import type { FlowNode } from "@nightshift/flows";
import type { OwnDevice, Placement } from "../../../../contract";
import type { Device } from "../../../../device";
import type { PlanInput, PlannedRun } from "../../..";
import type { RunPlanner } from "../../application/ports";

export function inMemoryRunPlanner() {
	let planOf:
		| ((input: Omit<PlanInput, "lastRun">) => Promise<PlannedRun>)
		| null = null;
	const misfits = new Map<string, string>();
	const lastRuns = new Map<string, string>();
	let placements: Placement[] = [];
	let devices: OwnDevice[] = [];

	const twin = {
		planned: [] as Omit<PlanInput, "lastRun">[],
		fitted: [] as string[],
		listed: [] as {
			spaceId: string;
			personId: string;
			projectId: string;
			ownOnly?: boolean;
		}[],
		planWith(plan: (input: Omit<PlanInput, "lastRun">) => Promise<PlannedRun>) {
			planOf = plan;
		},
		unfit(deviceId: string, words: string) {
			misfits.set(deviceId, words);
		},
		offer(list: { placements?: Placement[]; devices?: OwnDevice[] }) {
			placements = list.placements ?? placements;
			devices = list.devices ?? devices;
		},
		ranOn(projectId: string, deviceId: string) {
			lastRuns.set(projectId, deviceId);
		},

		async plan(input: Omit<PlanInput, "lastRun">) {
			twin.planned.push(input);
			if (!planOf) throw new Error("The test planned no run.");
			return planOf(input);
		},
		async misfit(_nodes: readonly FlowNode[], device: Device) {
			twin.fitted.push(device.id);
			return misfits.get(device.id) ?? null;
		},
		async placements(spaceId: string, personId: string, projectId: string) {
			twin.listed.push({ spaceId, personId, projectId });
			return placements.map((p) => ({ ...p }));
		},
		async devicesFor(
			spaceId: string,
			personId: string,
			projectId: string,
			ownOnly?: boolean,
		) {
			twin.listed.push({
				spaceId,
				personId,
				projectId,
				...(ownOnly ? { ownOnly } : {}),
			});
			return devices.map((d) => ({ ...d }));
		},
		async lastRunDevice(projectId: string) {
			return lastRuns.get(projectId) ?? null;
		},
	};
	return twin satisfies RunPlanner;
}

export type InMemoryRunPlanner = ReturnType<typeof inMemoryRunPlanner>;
