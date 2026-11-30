import type {
	LinkedHost,
	PairedDevice,
	SpaceDevice,
	ThisComputer,
} from "@/shared/api";

export type SpaceComputer = {
	id: string;
	name: string;
	platform: string | null;
	online: boolean | null;
	lastSeenAt: number | null;
	thisDevice: boolean;
	mine: boolean;
	owner: string | null;
	clones: SpaceDevice["clones"];
	offers: SpaceDevice["offers"];
	paired: PairedDevice | null;
};

export type SpaceHost =
	| {
			kind: "this-computer";
			computer: ThisComputer | null;
	  }
	| { kind: "linked"; host: LinkedHost };

export type SpaceView = {
	host: SpaceHost;
	yours: SpaceComputer[];
	members: SpaceComputer[];
};

export function spaceView(input: {
	spaceId: string;
	personal: boolean;
	thisComputer: ThisComputer | null;
	paired: PairedDevice[];
	devices: SpaceDevice[];
}): SpaceView {
	const linked = input.thisComputer?.hosts.find((host) =>
		host.spaces.some((space) => space.id === input.spaceId),
	);
	const host: SpaceHost = linked
		? { kind: "linked", host: linked }
		: { kind: "this-computer", computer: input.thisComputer };
	const pairedById = new Map(input.paired.map((d) => [d.id, d]));

	const computers = new Map<string, SpaceComputer>();
	for (const device of input.devices) {
		const paired =
			host.kind === "this-computer" ? pairedById.get(device.id) : undefined;
		computers.set(device.id, {
			...device,
			online: paired
				? paired.revokedAt === null && paired.online
				: device.online,
			paired: paired ?? null,
		});
	}
	const self = input.thisComputer;
	if (self && !computers.has(self.id)) {
		computers.set(self.id, {
			id: self.id,
			name: self.name,
			platform: self.platform,
			online: true,
			lastSeenAt: null,
			thisDevice: true,
			mine: true,
			owner: null,
			clones: [],
			offers: [],
			paired: null,
		});
	}
	if (input.personal && host.kind === "this-computer") {
		for (const paired of input.paired) {
			if (computers.has(paired.id)) continue;
			computers.set(paired.id, {
				id: paired.id,
				name: paired.name,
				platform: paired.platform,
				online: paired.revokedAt === null && paired.online,
				lastSeenAt: paired.lastSeenAt,
				thisDevice: false,
				mine: true,
				owner: null,
				clones: [],
				offers: [],
				paired,
			});
		}
	}

	const all = [...computers.values()];
	const byName = (a: SpaceComputer, b: SpaceComputer) =>
		a.name.localeCompare(b.name);
	return {
		host,
		yours: all
			.filter((c) => c.mine)
			.sort(
				(a, b) => Number(b.thisDevice) - Number(a.thisDevice) || byName(a, b),
			),
		members: all
			.filter((c) => !c.mine)
			.sort(
				(a, b) => (a.owner ?? "").localeCompare(b.owner ?? "") || byName(a, b),
			),
	};
}
