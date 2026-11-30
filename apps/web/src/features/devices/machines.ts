import type { SpaceComputer, SpaceView } from "./space-view";

export type Machine = {
	id: string | null;
	name: string;
	online: boolean | null;
	thisDevice: boolean;
	projectIds: string[] | null;
};

export type SpaceMachines = {
	starter: Machine;
	starterIsHost: boolean;
	computers: Machine[];
	byId(id: string): Machine | null;
};

function machineOf(computer: SpaceComputer): Machine {
	return {
		id: computer.id,
		name: computer.name,
		online: computer.thisDevice
			? true
			: computer.paired?.revokedAt != null
				? false
				: computer.online,
		thisDevice: computer.thisDevice,
		projectIds: computer.clones.map((clone) => clone.projectId),
	};
}

export function spaceMachines(view: SpaceView): SpaceMachines {
	const computers = [...view.yours, ...view.members].map(machineOf);
	const host = view.host;
	let starter: Machine;
	let starterIsHost: boolean;
	if (host.kind === "linked") {
		const known = computers.find(
			(c) => c.id === host.host.hostId || c.name === host.host.name,
		);
		starter = {
			id: known?.id ?? null,
			name: host.host.name,
			online:
				host.host.status === "online"
					? true
					: host.host.status === "connecting"
						? null
						: false,
			thisDevice: false,
			projectIds: known?.projectIds ?? [],
		};
		starterIsHost = true;
	} else {
		const self = computers.find((c) => c.thisDevice);
		starter = self ?? {
			id: null,
			name: host.computer?.name ?? "this computer",
			online: true,
			thisDevice: true,
			projectIds: null,
		};
		starterIsHost = host.computer?.host.enabled === true;
	}
	const all = [
		starter,
		...computers.filter((c) => !(starterIsHost && c.id === starter.id)),
	];
	return {
		starter,
		starterIsHost,
		computers,
		byId: (id) => all.find((c) => c.id === id) ?? null,
	};
}

export type FlowDeviceIds = { ids: readonly string[] };

const gone: Machine = {
	id: null,
	name: "Unknown device",
	online: null,
	thisDevice: false,
	projectIds: null,
};

export function neededMachines(
	machines: SpaceMachines,
	startsOnKeeper: boolean,
	flow: FlowDeviceIds | undefined,
): Machine[] {
	const out = new Map<string, Machine>();
	const add = (key: string, machine: Machine) => {
		if (!out.has(key)) out.set(key, machine);
	};
	if (startsOnKeeper) add(machines.starter.id ?? "starter", machines.starter);
	for (const id of flow?.ids ?? []) {
		const known = machines.byId(id);
		add(known?.id ?? id, known ?? gone);
	}
	return [...out.values()];
}
