import type { HourFacts } from "../../application/ports";
import type { HourFact } from "../../domain/hour-fact";

export function inMemoryHourFacts(): HourFacts & {
	set(fact: HourFact | null): void;
	asked: number[];
} {
	let fact: HourFact | null = null;
	const asked: number[] = [];
	return {
		asked,
		set(next) {
			fact = next;
		},
		async at(instant) {
			asked.push(instant);
			return fact;
		},
	};
}
