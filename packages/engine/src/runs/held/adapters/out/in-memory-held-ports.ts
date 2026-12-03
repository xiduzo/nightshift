import type { Actor, StartRunInput } from "../../../../contract";
import type { RunSummary } from "../../../../read";
import type {
	HoldPlace,
	RunStarts,
	ScheduledStarts,
	StartHours,
} from "../../application/ports";
import type { HeldTrigger } from "../../domain/held-start";

type HourPick = { at: number; share: number; now: boolean } | null;

export function inMemoryStartHours(): StartHours & {
	picks(next: HourPick): void;
} {
	let pick: HourPick = null;
	return {
		pick: async () => pick,
		picks(next) {
			pick = next;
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
