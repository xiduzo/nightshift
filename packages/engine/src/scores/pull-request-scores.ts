import type { Database } from "@nightshift/db";
import { event, run, runFacts as storedFacts } from "@nightshift/db/schema";
import type { JsonValue, WebhookEvent } from "@nightshift/flows";
import { isRecord } from "@nightshift/flows";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { RunLog, RunState, ScoreName } from "../log";
import { runFacts } from "../read";
import type { UsageNotes } from "../usage";

export type PullRequestNews =
	| { kind: "merged"; url: string; mergeSha: string | null }
	| { kind: "closed"; url: string }
	| { kind: "reverted"; url: string }
	| { kind: "reverted-commit"; sha: string };

export const REVERT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const text = (value: JsonValue | undefined): string | null =>
	typeof value === "string" && value.trim() !== "" ? value.trim() : null;

export function pullRequestKey(url: string): string {
	return url.trim().replace(/\/+$/, "").toLowerCase();
}

const REVERTS_PULL = /^Reverts\s+([\w.-]+\/[\w.-]+)#(\d+)\b/m;
const REVERTS_COMMIT = /This reverts commit ([0-9a-f]{7,40})\b/g;

function pullRequestEvent(body: Record<string, JsonValue>): PullRequestNews[] {
	const pr = body.pull_request;
	if (body.action !== "closed" || !isRecord(pr)) return [];
	const url = text(pr.html_url);
	if (!url) return [];
	if (pr.merged !== true) return [{ kind: "closed", url }];
	const news: PullRequestNews[] = [
		{ kind: "merged", url, mergeSha: text(pr.merge_commit_sha) },
	];
	const reverts = REVERTS_PULL.exec(text(pr.body) ?? "");
	if (reverts) {
		news.push({
			kind: "reverted",
			url: `https://github.com/${reverts[1]}/pull/${reverts[2]}`,
		});
	}
	return news;
}

function pushEvent(body: Record<string, JsonValue>): PullRequestNews[] {
	const repository = isRecord(body.repository) ? body.repository : {};
	const branch = text(repository.default_branch);
	if (!branch || body.ref !== `refs/heads/${branch}`) return [];
	const commits = Array.isArray(body.commits) ? body.commits : [];
	const shas = new Set<string>();
	for (const commit of commits) {
		const message = isRecord(commit) ? (text(commit.message) ?? "") : "";
		for (const match of message.matchAll(REVERTS_COMMIT)) {
			if (match[1]) shas.add(match[1]);
		}
	}
	return [...shas].map((sha) => ({ kind: "reverted-commit", sha }));
}

export function pullRequestNews(webhook: WebhookEvent): PullRequestNews[] {
	const body = webhook.body;
	if (!isRecord(body)) return [];
	switch (webhook.headers["x-github-event"]) {
		case "pull_request":
			return pullRequestEvent(body);
		case "push":
			return pushEvent(body);
		default:
			return [];
	}
}

export type PullRequestScoresDeps = {
	db: Database;
	log: Pick<RunLog, "append" | "state" | "walkerId" | "filled">;
	now(): number;
	usage?: UsageNotes;
};

export async function recordPullRequestScore(
	deps: Pick<PullRequestScoresDeps, "now" | "usage"> & {
		log: Pick<RunLog, "append" | "state">;
	},
	runId: string,
	score: ScoreName,
	label: string | null,
	outcomeAt?: number,
): Promise<void> {
	await deps.log.append({
		type: "Scored",
		runId,
		stepId: null,
		payload: { score, value: 1, label },
	});
	const state = await deps.log.state(runId);
	const opened = state.pullRequest?.at ?? state.started?.at;
	deps.usage?.note({
		kind: "run-scored",
		runId,
		score,
		value: 1,
		...(opened === undefined
			? {}
			: { elapsedMs: Math.max(0, (outcomeAt ?? deps.now()) - opened) }),
	});
}

const mergedOf = (state: RunState) =>
	state.scores.find((s) => s.payload.score === "pr_merged") ?? null;

const hasScore = (state: RunState, score: ScoreName) =>
	state.scores.some((s) => s.payload.score === score);

export function createPullRequestScores(deps: PullRequestScoresDeps) {
	const { db, log } = deps;

	async function runsOfPullRequest(
		projectId: string,
		url: string,
	): Promise<{ runId: string; state: RunState }[]> {
		const key = pullRequestKey(url);
		const pattern = `%${key.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
		await log.filled();
		const mention = await db
			.select({ runId: storedFacts.runId })
			.from(storedFacts)
			.where(sql`${storedFacts.facts} LIKE ${pattern} ESCAPE '\\'`);
		if (mention.length === 0) return [];
		const ids = await db
			.select({ runId: run.id })
			.from(run)
			.where(
				and(
					inArray(
						run.id,
						mention.map((row) => row.runId),
					),
					eq(run.projectId, projectId),
					eq(run.walkerId, await log.walkerId()),
				),
			);
		const found: { runId: string; state: RunState }[] = [];
		for (const { runId } of ids) {
			const state = await log.state(runId);
			const prUrl = runFacts(state).metrics.prUrl;
			if (prUrl && pullRequestKey(prUrl) === key) found.push({ runId, state });
		}
		return found;
	}

	async function runsOfMergeCommit(
		projectId: string,
		sha: string,
	): Promise<{ runId: string; state: RunState }[]> {
		const walkerId = await log.walkerId();
		const rows = await db
			.selectDistinct({ runId: event.runId })
			.from(event)
			.innerJoin(run, eq(run.id, event.runId))
			.where(
				and(
					eq(event.type, "Scored"),
					eq(run.projectId, projectId),
					eq(run.walkerId, walkerId),
					sql`json_extract(${event.payload}, '$.score') = 'pr_merged' AND json_extract(${event.payload}, '$.label') LIKE ${`${sha}%`}`,
				),
			);
		return Promise.all(
			rows
				.flatMap((row) => (row.runId ? [row.runId] : []))
				.map(async (runId) => ({ runId, state: await log.state(runId) })),
		);
	}

	async function write(
		runId: string,
		score: ScoreName,
		label: string | null,
	): Promise<void> {
		await recordPullRequestScore(deps, runId, score, label);
	}

	async function reverted(
		runId: string,
		state: RunState,
		at: number,
		label: string,
	): Promise<boolean> {
		const merged = mergedOf(state);
		if (!merged || hasScore(state, "reverted_within_7d")) return false;
		if (at - merged.at > REVERT_WINDOW_MS) return false;
		await write(runId, "reverted_within_7d", label);
		return true;
	}

	return {
		async take(projectId: string, webhook: WebhookEvent): Promise<number> {
			const at = deps.now();
			let written = 0;
			for (const news of pullRequestNews(webhook)) {
				if (news.kind === "reverted-commit") {
					for (const { runId, state } of await runsOfMergeCommit(
						projectId,
						news.sha,
					)) {
						if (await reverted(runId, state, at, news.sha)) written++;
					}
					continue;
				}
				for (const { runId, state } of await runsOfPullRequest(
					projectId,
					news.url,
				)) {
					if (news.kind === "reverted") {
						if (await reverted(runId, state, at, news.url)) written++;
						continue;
					}
					if (hasScore(state, "pr_merged")) continue;
					if (news.kind === "merged") {
						await write(runId, "pr_merged", news.mergeSha);
						written++;
					} else if (!hasScore(state, "pr_closed")) {
						await write(runId, "pr_closed", null);
						written++;
					}
				}
			}
			return written;
		},
	};
}
