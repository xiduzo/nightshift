import { type Leaf, leafOf, usualEnergy } from "./energy-compare";

export type ProfileStep = {
	profile: string;
	wh: number | null;
	outcome: string | null;
};

export type ProfileLeaf = { profile: string; leaf: Leaf | null };

const NOT_GOOD = new Set(["error", "stopped", "interrupted"]);

function good(step: ProfileStep): boolean {
	return step.outcome !== null && !NOT_GOOD.has(step.outcome);
}

function ofProfile(steps: readonly ProfileStep[]) {
	return {
		runs: steps.length,
		good: steps.filter(good).length,
		usualWh: usualEnergy(steps.map((step) => step.wh))?.median ?? null,
	};
}

export function profileLeaves(
	steps: readonly ProfileStep[],
	current: string,
): ProfileLeaf[] {
	const byProfile = new Map<string, ProfileStep[]>();
	for (const step of steps) {
		byProfile.set(step.profile, [...(byProfile.get(step.profile) ?? []), step]);
	}
	const now = ofProfile(byProfile.get(current) ?? []);
	return [...byProfile.entries()]
		.map(([profile, own]) => ({
			profile,
			leaf: profile === current ? null : leafOf(ofProfile(own), now),
		}))
		.sort(
			(a, b) =>
				(b.leaf?.saves ?? 0) - (a.leaf?.saves ?? 0) ||
				a.profile.localeCompare(b.profile),
		);
}
