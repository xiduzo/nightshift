import type { KnowledgeUse } from "@/shared/api";

const DAY = 24 * 60 * 60 * 1000;

const times = (count: number) => `${count} ${count === 1 ? "time" : "times"}`;

export function useLine(
	use: Pick<KnowledgeUse, "since" | "ways"> | undefined,
	now: number,
): string | null {
	if (!use) return null;
	const { searches, reads, byFile } = use.ways;
	if (searches + reads + byFile === 0) return null;
	const days = Math.round((now - use.since) / DAY);
	return `In ${days} days, agents searched ${times(searches)}, read ${reads} ${reads === 1 ? "file" : "files"} and looked in the folder ${times(byFile)}.`;
}
