import type { Database } from "@nightshift/db";
import { event, run } from "@nightshift/db/schema";
import { DAY_MS, nextClockTime, parseInstant } from "@nightshift/time";
import { and, eq } from "drizzle-orm";
import type { RunLog, RunState } from "../log";
import type { UsageNotes } from "../usage";
import {
	REVERT_WINDOW_MS,
	recordPullRequestScore,
} from "./pull-request-scores";

export type PullRequestView = {
	state: "open" | "merged" | "closed";
	mergeSha: string | null;
	mergedAt: string | null;
	closedAt: string | null;
	reverted: { label: string } | null;
};

export type PullRequestReader = {
	viewPullRequest(url: string): Promise<PullRequestView | null>;
};

function msUntilMorning(at: number): number {
	let wait = nextClockTime(at, 7, 0) - at;
	if (wait < 60_000) wait = nextClockTime(at + 60_000, 7, 0) - at;
	if (wait < 60_000) wait = DAY_MS;
	return wait;
}

const scored = (state: RunState, name: string) =>
	state.scores.find((score) => score.payload.score === name) ?? null;

function atOf(iso: string | null, fallback: number): number {
	if (!iso) return fallback;
	const parsed = parseInstant(iso);
	return Number.isNaN(parsed) ? fallback : parsed;
}

export function createPullRequestWatch(deps: {
	db: Database;
	log: Pick<RunLog, "append" | "state" | "walkerId">;
	now(): number;
	usage?: UsageNotes;
	github: PullRequestReader;
}) {
	const { db, log } = deps;

	async function scoreOne(runId: string, state: RunState): Promise<void> {
		const url = state.pullRequest?.url;
		if (!url) return;
		if (scored(state, "pr_closed")) return;
		const merged = scored(state, "pr_merged");
		const reverted = scored(state, "reverted_within_7d");
		if (merged && (reverted || deps.now() - merged.at > REVERT_WINDOW_MS)) {
			return;
		}
		const view = await deps.github.viewPullRequest(url);
		if (!view) return;
		if (merged && !reverted) {
			await maybeRevert(runId, view, merged.at);
			return;
		}
		if (view.state === "open") return;
		const outcomeAt = atOf(
			view.state === "merged" ? view.mergedAt : view.closedAt,
			deps.now(),
		);
		if (view.state === "merged") {
			await recordPullRequestScore(
				deps,
				runId,
				"pr_merged",
				view.mergeSha,
				outcomeAt,
			);
			if (view.reverted) await maybeRevert(runId, view, outcomeAt);
			return;
		}
		await recordPullRequestScore(deps, runId, "pr_closed", null, outcomeAt);
	}

	async function maybeRevert(
		runId: string,
		view: PullRequestView,
		mergedAt: number,
	): Promise<void> {
		if (!view.reverted) return;
		if (deps.now() - mergedAt > REVERT_WINDOW_MS) return;
		await recordPullRequestScore(
			deps,
			runId,
			"reverted_within_7d",
			view.reverted.label,
			deps.now(),
		);
	}

	async function score(): Promise<void> {
		const walkerId = await log.walkerId();
		const rows = await db
			.selectDistinct({ runId: event.runId })
			.from(event)
			.innerJoin(run, eq(run.id, event.runId))
			.where(
				and(eq(event.type, "PullRequestOpened"), eq(run.walkerId, walkerId)),
			);
		for (const row of rows) {
			if (!row.runId) continue;
			try {
				await scoreOne(row.runId, await log.state(row.runId));
			} catch {}
		}
	}

	function everyMorning(signal: AbortSignal): void {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const arm = () => {
			timer = setTimeout(() => {
				void score().catch(() => {});
				if (!signal.aborted) arm();
			}, msUntilMorning(deps.now()));
			timer.unref?.();
		};
		signal.addEventListener("abort", () => clearTimeout(timer), {
			once: true,
		});
		arm();
	}

	return { score, everyMorning };
}
