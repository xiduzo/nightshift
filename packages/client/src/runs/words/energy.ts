import type {
	CleanerCount,
	DayRange,
	EnergyPosition,
	ProfileLeaf,
	RunEnergy,
	SpendDays,
	UsualRange,
} from "../../dashboard";
import { formatWh } from "./format";

type Gap = Exclude<EnergyPosition, { kind: "typical" }>;

function gap(position: Gap): string {
	return `${position.percent}% ${position.kind === "above" ? "more" : "less"}`;
}

function runs(count: number): string {
	return count === 1 ? "1 run" : `${count} runs`;
}

export function energyLead(energy: {
	wh: number;
	position: EnergyPosition | null;
}): string {
	const { position } = energy;
	if (position === null) return `≈ ${formatWh(energy.wh)}`;
	return position.kind === "typical" ? "Typical" : gap(position);
}

export function energyCompared(position: EnergyPosition | null): string | null {
	if (position === null) return null;
	return position.kind === "typical"
		? "typical energy"
		: `${gap(position)} energy`;
}

export function energyChange(position: EnergyPosition): string {
	return position.kind === "typical" ? "About the same" : gap(position);
}

export function lastRunEnergy(last: {
	wh: number;
	position: EnergyPosition | null;
}): string {
	const { position } = last;
	if (position === null) return `The last run used ≈ ${formatWh(last.wh)}.`;
	if (position.kind === "typical") {
		return "The last run used a typical amount of energy.";
	}
	return `The last run used ${gap(position)} energy than a typical run.`;
}

export function usualRunEnergy(
	energy: Pick<RunEnergy, "usual" | "runs">,
): string | null {
	if (energy.usual === null) return null;
	return `A usual run of this flow uses ≈ ${formatWh(energy.usual)}, from ${energy.runs === 1 ? "1 finished run" : `${energy.runs} finished runs`}.`;
}

export function comparisonNeeds(
	energy: Pick<RunEnergy, "position" | "runs" | "needs">,
): string | null {
	if (energy.position !== null || energy.runs >= energy.needs) return null;
	return `A comparison needs ${energy.needs} finished runs of this flow. ${runs(energy.runs)} so far.`;
}

export function measuredWords(
	totalWh: number,
	measuredWh: number,
): string | null {
	if (measuredWh <= 0) return null;
	if (measuredWh >= totalWh) {
		return `All ${formatWh(measuredWh)} was measured on your computers.`;
	}
	return `Of that, ${formatWh(measuredWh)} was measured on your computers. The rest is an estimate of the models.`;
}

export function cleanerPercent(cleaner: CleanerCount): number {
	return Math.round((cleaner.in / cleaner.of) * 100);
}

export function cleanerShareWords(cleaner: CleanerCount): string {
	return `${cleanerPercent(cleaner)}% in cleaner hours`;
}

const PLACE: Record<UsualRange["place"], string> = {
	within: "within your usual range",
	above: "above your usual range",
	below: "below your usual range",
};

export function usualRangeWords(usual: Pick<UsualRange, "place">): string {
	return PLACE[usual.place];
}

function periods(range: DayRange, count: number): string {
	if (range === 7) return `${count} weeks`;
	if (range === 30) return `${count} months`;
	return `${count} periods of ${range} days`;
}

export function usualRangeHint(usual: UsualRange, range: DayRange): string {
	return `Your usual range is ≈ ${formatWh(usual.low)} to ${formatWh(usual.high)}, from the ${periods(range, usual.periods)} before.`;
}

export function usualRangeNeeds(
	energy: Pick<SpendDays["energy"], "wh" | "usual" | "usualNeeds">,
): string | null {
	if (energy.usual !== null || energy.wh === null) return null;
	return `A usual range needs runs in ${energy.usualNeeds} earlier periods.`;
}

export function leafShort(leaf: ProfileLeaf): string {
	return `leaf, ≈ ${leaf.saves}% less energy`;
}

export function leafSentence(profile: string, leaf: ProfileLeaf): string {
	return `Leaf: ${profile} used ≈ ${leaf.saves}% less energy on this step, and did well in ${leaf.good} of ${leaf.runs} runs.`;
}
