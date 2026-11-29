/**
 * The same answer of a person at one Gate, over the last runs of a flow:
 * a pattern that the next changes to try on the dashboard name, and that
 * the look back at a run turns into a proposed note. One rule for both.
 */

/** How many of the newest runs of a flow a pattern is read from. */
export const PATTERN_RUNS = 30;
/** A person gave the same answer this share of the times or more. */
const SAME_ANSWER_SHARE = 0.8;
/** The fewest answers of a person that make a pattern. */
const MIN_ANSWERS = 4;

/**
 * The answer a person gave most at one Gate, when it makes a pattern: at
 * least 4 answers of a person, and at least 4 of 5 of them the same.
 * `answers`: how often a person gave each answer. Null: no pattern.
 */
export function sameAnswer(
	answers: ReadonlyMap<string, number>,
): { choice: string; times: number; of: number } | null {
	const [choice, times] = [...answers].sort((a, b) => b[1] - a[1])[0] ?? [
		"",
		0,
	];
	let of = 0;
	for (const count of answers.values()) of += count;
	return of >= MIN_ANSWERS && times / of >= SAME_ANSWER_SHARE
		? { choice, times, of }
		: null;
}
