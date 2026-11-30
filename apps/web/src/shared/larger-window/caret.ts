export type Caret = readonly [start: number, end: number];

export function scrollTopNear(
	text: string,
	start: number,
	scrollHeight: number,
	clientHeight: number,
): number {
	const lines = text.split("\n").length;
	const before = text.slice(0, start).split("\n").length;
	const most = Math.max(0, scrollHeight - clientHeight);
	return Math.min(
		most,
		Math.max(0, (scrollHeight * before) / lines - clientHeight / 2),
	);
}
