import { spreadOf } from "./stats";

export type ProfileStep = {
	profile: string;
	wh: number | null;
	outcome: string | null;
};

const NOT_GOOD = new Set(["error", "stopped", "interrupted"]);

function good(step: ProfileStep): boolean {
	return step.outcome !== null && !NOT_GOOD.has(step.outcome);
}

export type ProfileEnergy = {
	profile: string;
	runs: number;
	good: number;
	usualWh: number | null;
};

export function profileEnergy(steps: readonly ProfileStep[]): ProfileEnergy[] {
	const byProfile = new Map<string, ProfileStep[]>();
	for (const step of steps) {
		byProfile.set(step.profile, [...(byProfile.get(step.profile) ?? []), step]);
	}
	return [...byProfile.entries()]
		.map(([profile, ofProfile]) => ({
			profile,
			runs: ofProfile.length,
			good: ofProfile.filter(good).length,
			usualWh:
				spreadOf(
					ofProfile.flatMap((step) => (step.wh === null ? [] : [step.wh])),
				)?.median ?? null,
		}))
		.sort((a, b) => b.runs - a.runs || a.profile.localeCompare(b.profile));
}
