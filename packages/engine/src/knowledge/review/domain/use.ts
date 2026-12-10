import { questionKey } from "./questions";

type KnowledgeUseHit = {
	path: string;
	section: string | null;
	line: number;
	page: number | null;
	found: ("words" | "meaning")[];
};

type KnowledgeReadFrom = { section?: string; line?: number; page?: number };

type UsePayload =
	| {
			type: "KnowledgeSearched";
			payload: { query: string; hits: KnowledgeUseHit[] };
	  }
	| {
			type: "KnowledgeRead";
			payload: {
				path: string;
				found: boolean;
				from?: KnowledgeReadFrom;
				way?: "file";
			};
	  };

export type KnowledgeUseRow = UsePayload & {
	at: number;
	runId: string | null;
	stepId: string | null;
};

export type AskedQuestion = {
	query: string;
	times: number;
	lastAt: number;
	runId: string | null;
	stepId: string | null;
	hits: KnowledgeUseHit[];
};

export const ASKED_WINDOW = 2_000;

export const ASKED_LIMIT = 50;

export function askedQuestionsOf(
	rows: readonly KnowledgeUseRow[],
	limit: number,
): AskedQuestion[] {
	const asked = new Map<string, AskedQuestion>();
	for (const row of rows) {
		if (row.type !== "KnowledgeSearched") continue;
		const key = questionKey(row.payload.query);
		const known = asked.get(key);
		if (known) {
			known.times++;
			continue;
		}
		if (asked.size >= limit) continue;
		asked.set(key, {
			query: row.payload.query,
			times: 1,
			lastAt: row.at,
			runId: row.runId,
			stepId: row.stepId,
			hits: row.payload.hits,
		});
	}
	return [...asked.values()];
}

type StepSource = {
	path: string;
	section: string | null;
	page: number | null;
	line: number;
	read: boolean;
};

const SOURCE_HITS = 3;
const MAX_SOURCES = 10;

export function stepSources(uses: readonly UsePayload[]): StepSource[] {
	const foundAt = new Map<string, KnowledgeUseHit>();
	const read = new Map<string, StepSource>();
	const found = new Map<string, StepSource>();
	for (const use of uses) {
		if (use.type === "KnowledgeSearched") {
			for (const [i, hit] of use.payload.hits.entries()) {
				foundAt.set(hit.path, hit);
				if (i < SOURCE_HITS && !found.has(hit.path)) {
					found.set(hit.path, {
						path: hit.path,
						section: hit.section,
						page: hit.page,
						line: hit.line,
						read: false,
					});
				}
			}
			continue;
		}
		const { path, found: there, from } = use.payload;
		if (!there || read.has(path)) continue;
		const hit = foundAt.get(path);
		const atHit =
			!from ||
			(from.section !== undefined &&
				from.section === hit?.section &&
				from.line === undefined);
		read.set(path, {
			path,
			section: atHit
				? (hit?.section ?? from?.section ?? null)
				: (from?.section ?? null),
			page: atHit ? (hit?.page ?? from?.page ?? null) : (from?.page ?? null),
			line: atHit ? (hit?.line ?? 1) : (from?.line ?? 1),
			read: true,
		});
	}
	return [
		...read.values(),
		...[...found.values()].filter((source) => !read.has(source.path)),
	].slice(0, MAX_SOURCES);
}

type KnowledgeFileUse = {
	path: string;
	found: number;
	read: number;
	lastAt: number;
	lastRunAt: number | null;
};

export type KnowledgeWays = {
	searches: number;
	reads: number;
	byFile: number;
};

export type KnowledgeUseReport = {
	since: number;
	unusedDays: number;
	runsUsedIt: boolean;
	ways: KnowledgeWays;
	files: KnowledgeFileUse[];
	unused: string[];
};

const DAY = 24 * 60 * 60 * 1000;
const USE_WINDOW_DAYS = 90;
export const USE_EVENTS = 20_000;
const FOUND_IN_TOP = 5;
const UNUSED_DAYS = 30;

export function useSince(now: number): number {
	return now - USE_WINDOW_DAYS * DAY;
}

export function unusedFiles(
	use: Pick<KnowledgeUseReport, "unusedDays" | "runsUsedIt" | "files">,
	listed: readonly { path: string; changedAt: number }[],
	now: number,
): string[] {
	if (!use.runsUsedIt) return [];
	const before = now - use.unusedDays * DAY;
	const lastRunAt = new Map(use.files.map((f) => [f.path, f.lastRunAt]));
	return listed
		.filter(
			(file) =>
				file.changedAt < before && (lastRunAt.get(file.path) ?? 0) < before,
		)
		.map((file) => file.path);
}

export function fileUseOf(
	rows: readonly KnowledgeUseRow[],
	listed: readonly { path: string; changedAt: number }[],
	now: number,
): KnowledgeUseReport {
	const since = useSince(now);
	const files = new Map<string, KnowledgeFileUse>();
	const use = (path: string, at: number, inRun: boolean) => {
		let file = files.get(path);
		if (!file) {
			file = { path, found: 0, read: 0, lastAt: at, lastRunAt: null };
			files.set(path, file);
		}
		file.lastAt = Math.max(file.lastAt, at);
		if (inRun) file.lastRunAt = Math.max(file.lastRunAt ?? at, at);
		return file;
	};
	const recent = now - UNUSED_DAYS * DAY;
	let runsUsedIt = false;
	const ways: KnowledgeWays = { searches: 0, reads: 0, byFile: 0 };
	for (const row of rows) {
		const inRun = row.runId !== null;
		if (inRun && row.at >= recent) runsUsedIt = true;
		if (row.type === "KnowledgeSearched") {
			ways.searches++;
			for (const hit of row.payload.hits.slice(0, FOUND_IN_TOP)) {
				use(hit.path, row.at, inRun).found++;
			}
			continue;
		}
		if (row.payload.way === "file") ways.byFile++;
		else ways.reads++;
		if (row.payload.found) use(row.payload.path, row.at, inRun).read++;
	}
	const used = {
		since,
		unusedDays: UNUSED_DAYS,
		runsUsedIt,
		ways,
		files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)),
	};
	return { ...used, unused: unusedFiles(used, listed, now) };
}
