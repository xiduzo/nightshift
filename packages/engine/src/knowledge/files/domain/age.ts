import { iso } from "@nightshift/time";

export type AgeOf = "updated" | "published" | "named" | "read" | "changed";

export type FileAge = {
	day: string | null;
	of: AgeOf | null;
	source: string | null;
};

export type KnowledgeAge = { day: string; of: AgeOf };

export type Aged = { age?: KnowledgeAge; source?: string };

export function aged(path: string, head: string, changedAt?: number): Aged {
	const { day, of, source } = fileAge(path, head, changedAt);
	return {
		...(day !== null && of !== null ? { age: { day, of } } : {}),
		...(source !== null ? { source } : {}),
	};
}

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const ISO_DAY = /^((?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))/;
const DAY_KEYS: readonly (readonly [
	Exclude<AgeOf, "named" | "changed">,
	RegExp,
])[] = [
	["updated", /^(?:updated|modified|last_modified|lastmod)$/],
	["published", /^(?:published|date|created)$/],
	["read", /^(?:read|fetched)$/],
];
const NAMED_DAY =
	/(?<![\p{L}\p{N}])((?:19|20)\d{2})(?:([-_.]?)(0[1-9]|1[0-2])(?:\2(0[1-9]|[12]\d|3[01]))?)?(?![\p{N}])/gu;

function frontMatter(head: string): Map<string, string> {
	const fields = new Map<string, string>();
	const block = FRONT_MATTER.exec(head)?.[1] ?? "";
	for (const line of block.split(/\r?\n/)) {
		const found = /^([A-Za-z_][\w-]*):\s*(.*?)\s*$/.exec(line);
		if (!found?.[1] || !found[2]) continue;
		fields.set(found[1].toLowerCase(), found[2].replace(/^["']|["']$/g, ""));
	}
	return fields;
}

function namedDay(path: string): string | null {
	let best: string | null = null;
	for (const found of path.matchAll(NAMED_DAY)) {
		const [, year, , month, day] = found;
		const named = [year, month, day].filter((part) => part).join("-");
		if (best === null || named.length >= best.length) best = named;
	}
	return best;
}

export function fileAge(
	path: string,
	head: string,
	changedAt?: number,
): FileAge {
	const fields = frontMatter(head);
	const link = fields.get("source") ?? fields.get("url") ?? "";
	const source = /^https?:\/\/\S+$/.test(link) ? link : null;
	const said = (keys: RegExp) => {
		for (const [key, value] of fields) {
			const day = keys.test(key) ? ISO_DAY.exec(value)?.[1] : undefined;
			if (day) return day;
		}
		return null;
	};
	const [updated, published, read] = DAY_KEYS.map(([, keys]) => said(keys));
	const named = namedDay(path);
	const changed =
		changedAt !== undefined && Number.isFinite(changedAt) && changedAt > 0
			? iso(changedAt).slice(0, 10)
			: null;
	const first = (
		[
			["updated", updated],
			["published", published],
			["named", named],
			["read", read],
			["changed", changed],
		] as const
	).find(([, day]) => day);
	return { day: first?.[1] ?? null, of: first?.[0] ?? null, source };
}
