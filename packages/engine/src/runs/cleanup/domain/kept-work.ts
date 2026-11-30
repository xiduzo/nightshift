const DAY_MS = 24 * 60 * 60_000;

export const KEPT_WORK_DAYS = 30;

export type KeptWorkFacts = {
	endedAt: number | null;
	keptAt: number | null;
	open: boolean;
	now: number;
};

export function keptWorkFate(facts: KeptWorkFacts): "free" | "keep" {
	if (facts.open) return "keep";
	const { endedAt, keptAt } = facts;
	const since =
		endedAt !== null && keptAt !== null
			? Math.max(endedAt, keptAt)
			: (endedAt ?? keptAt);
	if (since === null) return "keep";
	return since + KEPT_WORK_DAYS * DAY_MS <= facts.now ? "free" : "keep";
}

export type KeptWorkRemoval = {
	kept: boolean;
	expired: boolean;
	copy: boolean;
};

export function keptWorkGone(removals: readonly KeptWorkRemoval[]): boolean {
	const last = removals.findLast(
		(removal) => removal.kept || removal.expired || removal.copy,
	);
	return last?.expired ?? false;
}

export const KEPT_WORK_GONE = `The work of this run is gone. Night Shift keeps it for ${KEPT_WORK_DAYS} days after the run ends. Start a new run to do the work again.`;
