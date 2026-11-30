import type { RowBatch } from "@nightshift/engine";
import type {
	DeviceFacts,
	DeviceHistory,
	EngineDeviceRows,
	PersonalSpaces,
	ThisComputer,
} from "../../application/ports";

type Fact = Parameters<DeviceFacts["log"]>[0];

export interface LoggedFact {
	fact: Fact;
	withRows: boolean;
}

export function inMemoryDeviceFacts(
	run: (batch: RowBatch) => Promise<void>,
): DeviceFacts & { logged: LoggedFact[] } {
	const logged: LoggedFact[] = [];
	const twin = {
		logged,
		async log(fact: Fact, before?: RowBatch) {
			if (before) await run(before);
			logged.push({ fact, withRows: before !== undefined });
		},
	};
	return twin satisfies DeviceFacts;
}

export function inMemoryDeviceHistory() {
	const presence = new Map<string, string>();
	const walkerSeqs = new Map<string, number>();
	const twin = {
		presence,
		walkerSeqs,
		async devicePresence() {
			return new Map(presence);
		},
		async lastWalkerSeq(walkerId: string) {
			return walkerSeqs.get(walkerId) ?? 0;
		},
	};
	return twin satisfies DeviceHistory;
}

export function inMemoryEngineDeviceRows(note: (what: string) => RowBatch) {
	const adopts: Parameters<EngineDeviceRows["adopt"]>[0][] = [];
	const twin = {
		adopts,
		forget: (deviceId: string) => note(`forget ${deviceId}`),
		adopt: (move: Parameters<EngineDeviceRows["adopt"]>[0]) => {
			adopts.push(move);
			return note(`adopt ${move.from} ${move.to}`);
		},
	};
	return twin satisfies EngineDeviceRows;
}

export function inMemoryPersonalSpaces() {
	const spaces = new Map<string, string>();
	const twin = {
		spaces,
		add(personId: string) {
			spaces.set(personId, `personal-${personId}`);
		},
		idOf: async (personId: string) => spaces.get(personId) ?? null,
	};
	return twin satisfies PersonalSpaces;
}

export function inMemoryThisComputer(
	facts: {
		hostName?: string;
		container?: boolean;
		platform?: string;
		env?: Record<string, string | undefined>;
	} = {},
) {
	return {
		hostName: () => facts.hostName ?? "studio.local",
		inContainer: () => facts.container ?? false,
		platform: () => facts.platform ?? "darwin",
		env: () => facts.env ?? {},
	} satisfies ThisComputer;
}
