import type { KnowledgeHit } from "@/shared/api";

type Also = KnowledgeHit["also"][number];

const MATCH = {
	all: "All words",
	some: "Some words",
	meaning: "By meaning only",
} as const;

const AGE = {
	updated: "Updated",
	published: "Published",
	named: "Dated",
	read: "Read from the web on",
	changed: "Last changed here on",
} as const;

const COPY = {
	older: "Older version",
	shorter: "Shorter copy",
	same: "Nearly the same text",
} as const;

export const matchText = (hit: Pick<KnowledgeHit, "match">) => MATCH[hit.match];

export function wordsText(
	hit: Pick<KnowledgeHit, "match" | "words">,
): string | null {
	return hit.match === "some" && hit.words.length > 0
		? `Found: ${hit.words.join(", ")}`
		: null;
}

export function ageText(hit: Pick<KnowledgeHit, "age">): string | null {
	return hit.age ? `${AGE[hit.age.of]} ${hit.age.day}` : null;
}

export function placeText(
	spot: Pick<KnowledgeHit, "section" | "line" | "page">,
): string {
	return [spot.section, spot.page ? `page ${spot.page}` : `line ${spot.line}`]
		.filter(Boolean)
		.join(" · ");
}

export function copyText(copy: NonNullable<Also["copy"]>): string {
	return COPY[copy.why];
}

export function foldedOf(hit: Pick<KnowledgeHit, "also">) {
	return {
		copies: hit.also.flatMap((spot) => (spot.copy ? [spot.copy] : [])),
		sections: hit.also.filter((spot) => !spot.copy),
	};
}
