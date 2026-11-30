export const PATTERN_RUNS = 30;
const SAME_ANSWER_SHARE = 0.8;
const MIN_ANSWERS = 4;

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
