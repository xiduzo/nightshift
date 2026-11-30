const RELEASES = "https://github.com/xiduzo/nightshift/releases";

export type UpdateFeed = "stable" | "nightly";

export const UPDATE_FEEDS: Record<UpdateFeed, string> = {
	stable: `${RELEASES}/latest/download`,
	nightly: `${RELEASES}/download/nightly`,
};

export function feedOf(baseUrl: string): UpdateFeed {
	return baseUrl === UPDATE_FEEDS.nightly ? "nightly" : "stable";
}
