import { type FlowNode, profileOf } from "@nightshift/flows";
import type { StepRun } from "../../contract";
import type { Device } from "../../device";
import {
	type FallbackDevice,
	fallbackKey,
	type PlacedRun,
	placedRun,
	planOf,
	type RunPlan,
	type RunRow,
} from "../../log";
import { deriveWorktrees } from "../../read";
import type { StepBackup, StepMove, StepPlacement } from "../context";
import { capabilitiesFor, unfit } from "../fit";

export type PlacementDeps = {
	device: Pick<Device, "id">;
	devices: {
		deviceById(id: string, run: PlacedRun, name?: string): Device;
	};
	takenOverSecrets(at: { host: boolean }): string;
};

function nodeDevice(node: FlowNode): string | undefined {
	return "device" in node ? node.device : undefined;
}

function fallbackList(
	node: FlowNode,
	plan: RunPlan,
): readonly FallbackDevice[] {
	const { fallbacks } = plan;
	if (!fallbacks) return [];
	const placesItself =
		profileOf(node) !== undefined || nodeDevice(node) !== undefined;
	return placesItself
		? (fallbacks.nodes[fallbackKey(node)] ?? [])
		: fallbacks.run;
}

function stepRun(row: RunRow): StepRun {
	return { spaceId: row.spaceId, projectId: row.projectId, runId: row.id };
}

function forRun(device: Device, run: StepRun): Device {
	return {
		...device,
		session: (input) => device.session({ ...input, run }),
		exec: (input) => device.exec({ ...input, run }),
		callTool: (input) => device.callTool({ ...input, run }),
		request: (input) => device.request({ ...input, run }),
		decide: ((input: Parameters<Device["decide"]>[0]) =>
			device.decide({ ...input, run } as never)) as Device["decide"],
	};
}

function withProfileValues(device: Device, fields: object): Device {
	return {
		...device,
		session: (input) =>
			device.session("offered" in input ? input : { ...input, ...fields }),
		decide: ((input: Parameters<Device["decide"]>[0]) =>
			device.decide({ ...input, ...fields } as never)) as Device["decide"],
	};
}

export function createPlacement(deps: PlacementDeps) {
	function deviceOf(id: string, run: PlacedRun, name?: string): Device {
		return deps.devices.deviceById(id, run, run.plan.devices[id]?.name ?? name);
	}

	function onFallback(to: FallbackDevice, run: PlacedRun, row: RunRow): Device {
		const device = deviceOf(to.id, run, to.name);
		return forRun(
			to.fields ? withProfileValues(device, to.fields) : device,
			stepRun(row),
		);
	}

	function deviceFor(
		node: FlowNode,
		row: RunRow,
		movedTo?: string | null,
	): Device {
		const run = placedRun(row);
		if (movedTo) {
			const to = fallbackList(node, run.plan).find((f) => f.id === movedTo);
			if (!to) return forRun(deviceOf(movedTo, run), stepRun(row));
			return onFallback(to, run, row);
		}
		const id =
			profileOf(node)?.device ?? nodeDevice(node) ?? run.plan.device.id;
		return forRun(deviceOf(id, run), stepRun(row));
	}

	function deviceById(id: string, row: RunRow): Device {
		return forRun(deviceOf(id, placedRun(row)), stepRun(row));
	}

	function isDevice(id: string, device: Device, run: PlacedRun): boolean {
		return deviceOf(id, run).id === device.id;
	}

	async function fallbacksFor(node: FlowNode, row: RunRow): Promise<Device[]> {
		const run = placedRun(row);
		const fit: Device[] = [];
		for (const to of fallbackList(node, run.plan)) {
			const device = deviceOf(to.id, run, to.name);
			const asThere = { ...node, ...to.fields } as FlowNode;
			const why = await unfit(
				{
					name: device.name,
					offline: !(await device.state()).online,
					hasClone: true,
				},
				[asThere],
				() => capabilitiesFor([asThere], device).catch(() => null),
			);
			if (why !== null) continue;
			fit.push(onFallback(to, run, row));
		}
		return fit;
	}

	async function backupFor(input: StepBackup): Promise<Device | null> {
		const { log, node, run: row } = input;
		if (input.hasSession) return null;
		const run = placedRun(row);
		const state = await log.state(row.id);
		if (input.inWorktree && state.runFolder) return null;
		const { holder } = deriveWorktrees(state, row);
		const holderOnline =
			!input.inWorktree || (await deviceOf(holder, run).state()).online;
		for (const to of await fallbacksFor(node, row)) {
			if (holderOnline || isDevice(holder, to, run)) return to;
		}
		return null;
	}

	async function moveStep(input: StepMove): Promise<Device | null> {
		const { log, run: row, stepId, from } = input;
		const run = placedRun(row);
		const to = await backupFor(input);
		if (to) {
			await log.append({
				type: "StepMoved",
				runId: row.id,
				stepId,
				payload: { from: from.id, to: to.id },
			});
			await log.append({
				type: "RunWarned",
				runId: row.id,
				stepId,
				payload: {
					kind: "device-fallback",
					message: `${from.name} is offline. ${to.name} takes over this step. ${deps.takenOverSecrets({ host: to.id === run.plan.fallbacks?.hostId })}`,
				},
			});
		}
		return to;
	}

	function placedHere(row: RunRow): boolean {
		const at = planOf(row).device.id;
		return at === deps.device.id || at === row.walkerId;
	}

	const placement: StepPlacement & { placedHere: typeof placedHere } = {
		deviceFor,
		deviceById,
		backupFor,
		moveStep,
		placedHere,
	};
	return placement;
}
