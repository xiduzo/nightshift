import { DEFAULT_GATE_URGENCY, type GateUrgency } from "@nightshift/flows";
import { gateKey, parseGateKey } from "../../../contract";
import type { NotifierFact } from "./facts";

export type OpenGateRef = {
	runId: string;
	stepId: string;
	lockScreen?: boolean;
	choices?: string[];
	answerPending?: boolean;
};

export type GateChanges = {
	opened: {
		key: string;
		runId: string;
		stepId: string;
		urgency: GateUrgency;
	}[];
	closed: string[];
};

export type GateTracker = {
	baseline(spaceIds: readonly string[]): Promise<void>;
	apply(spaceId: string, facts: readonly NotifierFact[]): Promise<GateChanges>;
	recheck(spaceId: string, runId: string): Promise<GateChanges>;
	isOpen(spaceId: string, key: string): boolean;
	factsOf(spaceId: string, key: string): OpenGateRef | undefined;
	open(): { spaceId: string; key: string; runId: string; stepId: string }[];
};

type SpaceGates = {
	known: Set<string>;
	answered: Set<string>;
};

export function createGateTracker(
	openGates: (spaceId: string) => Promise<OpenGateRef[]>,
): GateTracker {
	const spaces = new Map<string, SpaceGates>();
	const facts = new Map<string, Map<string, OpenGateRef>>();

	function gatesOf(spaceId: string): SpaceGates {
		let gates = spaces.get(spaceId);
		if (!gates) {
			gates = { known: new Set(), answered: new Set() };
			spaces.set(spaceId, gates);
		}
		return gates;
	}

	async function read(spaceId: string): Promise<Map<string, OpenGateRef>> {
		const gates = await openGates(spaceId);
		const open = new Map(gates.map((gate) => [gateKey(gate), gate]));
		facts.set(spaceId, open);
		return open;
	}

	function waits(open: Map<string, OpenGateRef>, key: string): boolean {
		const gate = open.get(key);
		return gate !== undefined && !gate.answerPending;
	}

	function reconcile(gates: SpaceGates, open: Map<string, OpenGateRef>) {
		const closed: string[] = [];
		for (const key of gates.known) {
			if (waits(open, key)) continue;
			gates.known.delete(key);
			closed.push(key);
			if (open.has(key)) gates.answered.add(key);
		}
		for (const key of gates.answered) {
			if (!open.has(key)) {
				gates.answered.delete(key);
			} else if (waits(open, key)) {
				gates.answered.delete(key);
				gates.known.add(key);
			}
		}
		return closed;
	}

	function runsOf(gates: SpaceGates): Set<string | undefined> {
		return new Set(
			[...gates.known, ...gates.answered].map(
				(key) => parseGateKey(key)?.runId,
			),
		);
	}

	return {
		async baseline(spaceIds) {
			for (const spaceId of spaceIds) {
				const open = await read(spaceId);
				const gates: SpaceGates = { known: new Set(), answered: new Set() };
				for (const key of open.keys()) {
					(waits(open, key) ? gates.known : gates.answered).add(key);
				}
				spaces.set(spaceId, gates);
			}
		},

		async apply(spaceId, landed) {
			const gates = gatesOf(spaceId);
			const asked = new Map(
				landed.flatMap((f) =>
					f.kind === "gate-opened"
						? [[gateKey(f), f.urgency ?? DEFAULT_GATE_URGENCY] as const]
						: [],
				),
			);
			const runs = runsOf(gates);
			if (asked.size === 0 && !landed.some((f) => runs.has(f.runId))) {
				return { opened: [], closed: [] };
			}
			const open = await read(spaceId);
			const closed = reconcile(gates, open);
			const opened: GateChanges["opened"] = [];
			for (const [key, urgency] of asked) {
				const gate = parseGateKey(key);
				if (!gate || !waits(open, key) || gates.known.has(key)) continue;
				gates.known.add(key);
				opened.push({ key, ...gate, urgency });
			}
			return { opened, closed };
		},

		async recheck(spaceId, runId) {
			const gates = gatesOf(spaceId);
			if (!runsOf(gates).has(runId)) return { opened: [], closed: [] };
			return { opened: [], closed: reconcile(gates, await read(spaceId)) };
		},

		isOpen: (spaceId, key) => spaces.get(spaceId)?.known.has(key) ?? false,
		factsOf: (spaceId, key) => facts.get(spaceId)?.get(key),
		open: () =>
			[...spaces].flatMap(([spaceId, gates]) =>
				[...gates.known].flatMap((key) => {
					const gate = parseGateKey(key);
					return gate ? [{ spaceId, key, ...gate }] : [];
				}),
			),
	};
}
