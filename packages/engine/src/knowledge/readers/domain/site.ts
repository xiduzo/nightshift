export type Robots = {
	blocked: string[];
	sitemaps: string[];
};

export function parseRobots(origin: string, text: string): Robots {
	const blocked: string[] = [];
	const sitemaps: string[] = [];
	let agents = false;
	let applies = false;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/#.*/, "");
		const colon = line.indexOf(":");
		if (colon < 0) continue;
		const key = line.slice(0, colon).trim().toLowerCase();
		const value = line.slice(colon + 1).trim();
		if (key === "user-agent") {
			if (!agents) applies = false;
			agents = true;
			if (value === "*") applies = true;
			continue;
		}
		agents = false;
		if (key === "disallow" && applies && value !== "") {
			blocked.push(`${origin}${value.replace(/\*.*/, "").replace(/\$$/, "")}`);
		} else if (key === "sitemap" && value !== "") {
			sitemaps.push(value);
		}
	}
	return { blocked, sitemaps };
}

export const cleanAddress = (url: string) =>
	url.replace(/#.*/, "").replace(/\?.*/, "");

export function folderOf(url: string): string {
	const clean = cleanAddress(url);
	return /^[A-Za-z]+:\/\/[^/]+\//.test(clean)
		? clean.replace(/[^/]*$/, "")
		: `${clean}/`;
}

export function sitemapLocs(xml: string): { index: boolean; locs: string[] } {
	const locs = [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map((match) =>
		(match[1] ?? "").replace(/&amp;/g, "&"),
	);
	return { index: /<sitemapindex/.test(xml), locs };
}
