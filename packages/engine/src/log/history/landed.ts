import type { Database } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
import { and, asc, desc, eq, gt, isNotNull, type SQL } from "drizzle-orm";

import type { LandedEvent, RunLog } from "../run-log";

export type LandedFeed = {
	subscribe(listener: LandedRunListener, scope?: LandedScope): () => void;
	hasAfter(
		spaces: readonly string[],
		cursors: Cursors,
		walkers?: WalkerScope,
	): boolean;
	walkersAfter(
		spaces: readonly string[],
		cursors: Cursors,
		walkers?: WalkerScope,
	): Promise<WalkerAfter[]>;
	reread(): void;
	close(): void;
};

export type LandedRunEvent = LandedEvent & { runId: string };

export type LandedRunListener = (events: readonly LandedRunEvent[]) => void;

export type WalkerScope = { only?: string; except?: string };

export type LandedScope = WalkerScope & { spaces?: readonly string[] };

export type WalkerAfter = {
	spaceId: string;
	walkerId: string;
	after: number;
	latest: number;
};

type Cursors = Readonly<Record<string, Readonly<Record<string, number>>>>;

type Counts = Map<string, Map<string, number>>;

const allows = (walkers: WalkerScope | undefined, walkerId: string) =>
	(walkers?.only === undefined || walkerId === walkers.only) &&
	walkerId !== walkers?.except;

function count(into: Counts, e: LandedRunEvent): void {
	let walkers = into.get(e.spaceId);
	if (!walkers) {
		walkers = new Map();
		into.set(e.spaceId, walkers);
	}
	if ((walkers.get(e.walkerId) ?? 0) < e.walkerSeq) {
		walkers.set(e.walkerId, e.walkerSeq);
	}
}

type WalkerKey = { spaceId: string; walkerId: string };

const ofRuns = isNotNull(event.runId);

function firstWalker(db: Database, where: SQL | undefined) {
	return db
		.select({ spaceId: event.spaceId, walkerId: event.walkerId })
		.from(event)
		.where(and(ofRuns, where))
		.orderBy(asc(event.spaceId), asc(event.walkerId))
		.limit(1)
		.get();
}

async function nextWalker(
	db: Database,
	after: WalkerKey,
): Promise<WalkerKey | undefined> {
	const same = await firstWalker(
		db,
		and(eq(event.spaceId, after.spaceId), gt(event.walkerId, after.walkerId)),
	);
	return same ?? firstWalker(db, gt(event.spaceId, after.spaceId));
}

async function topOf(db: Database, key: WalkerKey): Promise<number> {
	const top = await db
		.select({ walkerSeq: event.walkerSeq })
		.from(event)
		.where(
			and(
				ofRuns,
				eq(event.spaceId, key.spaceId),
				eq(event.walkerId, key.walkerId),
			),
		)
		.orderBy(desc(event.walkerSeq))
		.limit(1)
		.get();
	return top?.walkerSeq ?? 0;
}

async function latestPerWalker(db: Database): Promise<Counts> {
	const fresh: Counts = new Map();
	for (
		let key = await firstWalker(db, undefined);
		key;
		key = await nextWalker(db, key)
	) {
		const walkers = fresh.get(key.spaceId) ?? new Map<string, number>();
		walkers.set(key.walkerId, await topOf(db, key));
		fresh.set(key.spaceId, walkers);
	}
	return fresh;
}

export function createLandedFeed(deps: {
	db: Database;
	log: Pick<RunLog, "onLanded">;
}): LandedFeed {
	const { db, log } = deps;
	let latest: Counts = new Map();
	let moves = 0;
	let readFor = -1;
	let reading: Promise<void> | null = null;
	let meanwhile: LandedRunEvent[] = [];
	const listeners = new Set<{
		listener: LandedRunListener;
		scope: LandedScope;
		spaces: ReadonlySet<string> | null;
	}>();

	const known = () => readFor === moves;

	function read(): Promise<void> {
		reading ??= (async () => {
			const at = moves;
			meanwhile = [];
			const fresh = await latestPerWalker(db);
			for (const e of meanwhile) count(fresh, e);
			latest = fresh;
			readFor = at;
		})().finally(() => {
			reading = null;
			meanwhile = [];
		});
		return reading;
	}

	function refresh(): void {
		void (async () => {
			while (!known()) await read();
		})().catch((error: unknown) => {
			console.error(
				"[engine] could not read the latest events per Walker:",
				error,
			);
		});
	}

	const off = log.onLanded((events) => {
		const ofRuns = events.filter((e): e is LandedRunEvent => e.runId !== null);
		for (const e of ofRuns) {
			count(latest, e);
			if (reading) meanwhile.push(e);
		}
		if (events.some((e) => e.type === "ProjectMoved")) {
			moves++;
			refresh();
		}
		if (ofRuns.length === 0) return;
		for (const { listener, scope, spaces } of [...listeners]) {
			const taken = ofRuns.filter(
				(e) =>
					(spaces === null || spaces.has(e.spaceId)) &&
					allows(scope, e.walkerId),
			);
			if (taken.length === 0) continue;
			try {
				listener(taken);
			} catch (error) {
				console.error("[engine] a listener of new run events failed:", error);
			}
		}
	});
	refresh();

	function after(
		spaces: readonly string[],
		cursors: Cursors,
		walkers: WalkerScope | undefined,
	): WalkerAfter[] {
		const found: WalkerAfter[] = [];
		for (const spaceId of new Set(spaces)) {
			for (const [walkerId, last] of latest.get(spaceId) ?? []) {
				if (!allows(walkers, walkerId)) continue;
				const at = cursors[spaceId]?.[walkerId] ?? 0;
				if (last > at) {
					found.push({ spaceId, walkerId, after: at, latest: last });
				}
			}
		}
		return found;
	}

	return {
		subscribe(listener, scope = {}) {
			const entry = {
				listener,
				scope,
				spaces: scope.spaces ? new Set(scope.spaces) : null,
			};
			listeners.add(entry);
			return () => {
				listeners.delete(entry);
			};
		},

		hasAfter(spaces, cursors, walkers) {
			return !known() || after(spaces, cursors, walkers).length > 0;
		},

		async walkersAfter(spaces, cursors, walkers) {
			while (!known()) await read();
			return after(spaces, cursors, walkers);
		},

		reread() {
			moves++;
			refresh();
		},

		close() {
			off();
			listeners.clear();
		},
	};
}
