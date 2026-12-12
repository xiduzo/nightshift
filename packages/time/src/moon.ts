import { DAY_MS, type Instant, now } from "./clock";

export type MoonPhase = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

const SYNODIC_MONTH_MS = 29.530588853 * DAY_MS;
const NEW_MOON: Instant = Date.UTC(2000, 0, 6, 18, 14);

export function moonPhase(at: Instant = now()): MoonPhase {
	const age = (at - NEW_MOON) / SYNODIC_MONTH_MS;
	const fraction = age - Math.floor(age);
	return (Math.round(fraction * 8) % 8) as MoonPhase;
}

const SETTLE_MS = 1400;

export function moonSettle(
	target: MoonPhase,
): { phase: MoonPhase; at: number }[] {
	return Array.from({ length: 8 }, (_, step) => {
		const progress = step / 7;
		return {
			phase: ((target + 1 + step) % 8) as MoonPhase,
			at: Math.round(SETTLE_MS * progress * progress),
		};
	});
}
