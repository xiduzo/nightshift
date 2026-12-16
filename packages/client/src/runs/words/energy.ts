import type {
	CleanerCount,
	EnergyPosition,
	ProfileLeaf,
	RunEnergy,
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

export function leafShort(leaf: ProfileLeaf): string {
	return `leaf, ≈ ${leaf.saves}% less energy`;
}

export function leafSentence(profile: string, leaf: ProfileLeaf): string {
	return `Leaf: ${profile} used ≈ ${leaf.saves}% less energy on this step, and did well in ${leaf.good} of ${leaf.runs} runs.`;
}
