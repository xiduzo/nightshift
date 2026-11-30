export const CONTENT_GRACE_MS = 7 * 24 * 60 * 60_000;

export type CollectResult = {
	removed: number;
	waiting: number;
};
