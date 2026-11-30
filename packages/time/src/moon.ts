import { DAY_MS, type Instant, now } from "./clock";

export type MoonPhase = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

const SYNODIC_MONTH_MS = 29.530588853 * DAY_MS;
const NEW_MOON: Instant = Date.UTC(2000, 0, 6, 18, 14);

export function moonPhase(at: Instant = now()): MoonPhase {
	const age = (at - NEW_MOON) / SYNODIC_MONTH_MS;
	const fraction = age - Math.floor(age);
	return (Math.round(fraction * 8) % 8) as MoonPhase;
}
