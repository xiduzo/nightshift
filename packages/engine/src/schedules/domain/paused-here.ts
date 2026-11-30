import type { Schedule } from "@nightshift/flows";
import { stableJson } from "@nightshift/flows";

export function readHere(
	schedule: Schedule,
	paused: ReadonlySet<string>,
): Schedule {
	return paused.has(schedule.id) ? pausedForm(schedule) : schedule;
}

export function savedHere(
	saved: readonly Schedule[],
	stored: readonly Schedule[],
	paused: ReadonlySet<string>,
): { schedules: Schedule[]; ended: string[] } {
	const before = new Map(stored.map((s) => [s.id, s]));
	const ended = [...paused].filter(
		(id) => !saved.some((s) => s.id === id && !s.enabled),
	);
	const schedules = saved.map((schedule) => {
		const was = before.get(schedule.id);
		if (!was?.enabled || schedule.enabled || !paused.has(schedule.id)) {
			return schedule;
		}
		const kept = {
			...schedule,
			enabled: true,
			...(was.person === undefined ? {} : { person: was.person }),
		};
		if (was.timeZone === undefined) {
			const { timeZone: _clock, ...rest } = kept;
			if (stableJson(rest) === stableJson(was)) return was;
		}
		return kept;
	});
	return { schedules, ended };
}

export function pausedForm(schedule: Schedule): Schedule {
	if (!schedule.enabled) return schedule;
	const { person: _person, ...rest } = schedule;
	return { ...rest, enabled: false };
}
