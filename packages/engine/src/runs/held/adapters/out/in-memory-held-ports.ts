import type { Actor, StartRunInput } from "../../../../contract";
import type { RunSummary } from "../../../../read";
import type {
	HoldPlace,
	HostHolds,
	RunStarts,
	ScheduledStarts,
	StartHours,
} from "../../application/ports";
import type { HeldStartView, HeldTrigger } from "../../domain/held-start";

type HourPick = { at: number; share: number; now: boolean } | null;

type ForecastHour = { at: number; share: number; cleaner: boolean };

export function inMemoryStartHours(): StartHours & {
	picks(next: HourPick): void;
	forecasts(next: ForecastHour[]): void;
} {
	let pick: HourPick = null;
	let forecast: ForecastHour[] = [];
	return {
		pick: async () => pick,
		hours: async (from, until) =>
			forecast.filter((hour) => hour.at >= from && hour.at < until),
		picks(next) {
			pick = next;
		},
		forecasts(next) {
			forecast = next;
		},
	};
}

export function inMemoryRunStarts(): RunStarts & {
	started: { actor: Actor; request: StartRunInput & { spaceId: string } }[];
	refuses(error: Error | null): void;
} {
	const started: {
		actor: Actor;
		request: StartRunInput & { spaceId: string };
	}[] = [];
	let refusal: Error | null = null;
	return {
		started,
		async start(actor, request) {
			if (refusal) throw refusal;
			started.push({ actor, request });
			return { id: `run-${started.length}` } as RunSummary;
		},
		refuses(error) {
			refusal = error;
		},
	};
}

export function inMemoryHoldPlace(walkerId: string): HoldPlace {
	return { walkerId: async () => walkerId };
}

export function inMemoryScheduledStarts(): ScheduledStarts & {
	started: { input: StartRunInput; trigger: HeldTrigger }[];
} {
	const started: { input: StartRunInput; trigger: HeldTrigger }[] = [];
	return {
		started,
		async start(input, trigger) {
			started.push({ input, trigger });
			return { id: `scheduled-run-${started.length}` } as RunSummary;
		},
	};
}

export function inMemoryHostHolds(): HostHolds & {
	keeps(spaceId: string, holds: HeldStartView[]): void;
	asked: string[];
} {
	const kept = new Map<string, HeldStartView[]>();
	const asked: string[] = [];
	return {
		asked,
		keeps(spaceId, holds) {
			kept.set(spaceId, holds);
		},
		async hostedElsewhere(spaceId) {
			return kept.has(spaceId);
		},
		async list({ spaceId, projectId }) {
			return (kept.get(spaceId) ?? []).filter(
				(held) => projectId === undefined || held.projectId === projectId,
			);
		},
		async startNow({ holdId }) {
			asked.push(`start ${holdId}`);
			return { runId: `host-run-${holdId}` };
		},
		async cancel({ holdId }) {
			asked.push(`cancel ${holdId}`);
		},
	};
}
