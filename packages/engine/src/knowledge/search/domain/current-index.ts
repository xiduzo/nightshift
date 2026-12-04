export type CurrentIndex = { opening: number; at: number; files: number };

export const CURRENT_FOR_MS = 60_000;

export function mayBeCurrent(
	kept: CurrentIndex | undefined,
	opening: number,
	now: number,
): kept is CurrentIndex {
	return (
		kept !== undefined &&
		kept.opening === opening &&
		now - kept.at < CURRENT_FOR_MS
	);
}
