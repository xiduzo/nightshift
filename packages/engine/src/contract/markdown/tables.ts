const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

export function tableHeadAbove(
	lines: readonly string[],
	at: number,
): number | null {
	if (!TABLE_ROW.test(lines[at] ?? "")) return null;
	let top = at;
	while (top > 0 && TABLE_ROW.test(lines[top - 1] ?? "")) top--;
	const rule = lines[top + 1] ?? "";
	return at >= top + 2 && rule.includes("-") && TABLE_RULE.test(rule)
		? top
		: null;
}
