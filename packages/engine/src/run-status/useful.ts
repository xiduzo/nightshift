export function usefulAnswer(
	scores: readonly { score: string; value: number }[] | undefined,
): boolean | null {
	let answer: boolean | null = null;
	for (const { score, value } of scores ?? []) {
		if (score === "useful") answer = value > 0;
	}
	return answer;
}
