export function finishedShare(finished: number, ended: number): number | null {
	return ended > 0 ? Math.round((finished / ended) * 100) : null;
}
