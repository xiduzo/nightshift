import { findProgram } from "@nightshift/agents/types";
import { Refusal } from "@nightshift/refusal";
import { type GitResult, type GitRunOptions, runProcess } from "../git";
import type { PullRequestView } from "../scores";

export type GitHubRepoName = { owner: string; repo: string };

export type GitHubAccess = "missing" | "signed-out" | "signed-in";

export type GitHubRepo = {
	name: string;
	description: string | null;
	private: boolean;
};

export type GitHubCli = {
	access(): Promise<GitHubAccess>;
	repos(): Promise<GitHubRepo[]>;
	clone(
		repo: GitHubRepoName,
		into: string,
		cwd: string,
		options?: GitRunOptions,
	): Promise<GitResult>;
	viewPullRequest(url: string): Promise<PullRequestView | null>;
};

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

export function parseGitHubRepo(input: string): GitHubRepoName | null {
	const text = input.trim();
	const path =
		/^git@github\.com:(.+)$/i.exec(text)?.[1] ??
		/^(?:https?|ssh|git):\/\/(?:[^@/]+@)?(?:www\.)?github\.com(?::\d+)?\/(.+)$/i.exec(
			text,
		)?.[1] ??
		/^(?:www\.)?github\.com\/(.+)$/i.exec(text)?.[1] ??
		/^([^:/\s]+\/[^/\s]+?)\/?$/.exec(text)?.[1] ??
		null;
	if (path === null) return null;
	const [owner = "", rawRepo = ""] = path.split(/[?#]/)[0]?.split("/") ?? [];
	const repo = rawRepo.replace(/\.git$/i, "");
	if (!OWNER.test(owner) || !REPO.test(repo)) return null;
	if (repo === "." || repo === "..") return null;
	return { owner, repo };
}

export function gitHubRepoLabel(name: GitHubRepoName): string {
	return `${name.owner}/${name.repo}`;
}

const ASK_TIMEOUT_MS = 20_000;

const GH_ENV = {
	GH_PROMPT_DISABLED: "1",
	GH_NO_UPDATE_NOTIFIER: "1",
	GIT_TERMINAL_PROMPT: "0",
	NO_COLOR: "1",
};

type GhDeps = {
	which: (name: string) => string | null;
	run: (
		argv: string[],
		cwd: string,
		options: GitRunOptions,
	) => Promise<GitResult>;
};

export function systemGitHubCli(
	deps: GhDeps = { which: (name) => findProgram(name), run: runProcess },
): GitHubCli {
	const gh = (args: string[], cwd: string, options: GitRunOptions = {}) =>
		deps.run(["gh", ...args], cwd, {
			...options,
			env: { ...GH_ENV, ...options.env },
		});
	return {
		async access() {
			if (deps.which("gh") === null) return "missing";
			const result = await gh(
				["auth", "status", "--hostname", "github.com"],
				process.cwd(),
				{ timeoutMs: ASK_TIMEOUT_MS },
			).catch(() => null);
			return result?.exitCode === 0 ? "signed-in" : "signed-out";
		},
		async repos() {
			if (deps.which("gh") === null) return [];
			const result = await gh(
				[
					"api",
					"user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member",
					"--paginate",
					"--slurp",
				],
				process.cwd(),
				{ timeoutMs: ASK_TIMEOUT_MS },
			);
			if (result.exitCode !== 0) {
				throw new Refusal(
					"unavailable",
					"GitHub did not list your repositories. Try again, or enter one yourself.",
				);
			}
			return reposOf(result.stdout);
		},
		clone(repo, into, cwd, options = {}) {
			return gh(
				["repo", "clone", gitHubRepoLabel(repo), into, "--", "--quiet"],
				cwd,
				options,
			);
		},
		viewPullRequest(url) {
			return readPullRequest(gh, deps.which, url);
		},
	};
}

const PULL = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/i;
const REVERTS_PULL = /Reverts\s+([\w.-]+)\/([\w.-]+)#(\d+)\b/i;
const REVERTS_COMMIT = /This reverts commit ([0-9a-f]{7,40})\b/i;

type GhRun = (
	args: string[],
	cwd: string,
	options?: GitRunOptions,
) => Promise<GitResult>;

async function readPullRequest(
	gh: GhRun,
	which: (name: string) => string | null,
	url: string,
): Promise<PullRequestView | null> {
	if (which("gh") === null) return null;
	const parsed = PULL.exec(url.trim());
	if (!parsed) return null;
	try {
		const result = await gh(
			[
				"pr",
				"view",
				url,
				"--json",
				"state,mergedAt,closedAt,mergeCommit,url,number",
			],
			process.cwd(),
			{ timeoutMs: ASK_TIMEOUT_MS },
		);
		if (result.exitCode !== 0) return null;
		const body = JSON.parse(result.stdout) as {
			state?: string;
			mergedAt?: string | null;
			closedAt?: string | null;
			mergeCommit?: { oid?: string } | null;
		};
		const state = body.state?.toUpperCase();
		const mapped =
			state === "OPEN"
				? "open"
				: state === "MERGED"
					? "merged"
					: state === "CLOSED"
						? "closed"
						: null;
		if (!mapped) return null;
		const mergeSha = body.mergeCommit?.oid ?? null;
		const reverted =
			mapped === "merged"
				? await revertOf(
						gh,
						parsed[1] ?? "",
						parsed[2] ?? "",
						parsed[3] ?? "",
						mergeSha,
					)
				: null;
		return {
			state: mapped,
			mergeSha,
			mergedAt: body.mergedAt ?? null,
			closedAt: body.closedAt ?? null,
			reverted,
		};
	} catch {
		return null;
	}
}

async function revertOf(
	gh: GhRun,
	owner: string,
	repo: string,
	number: string,
	mergeSha: string | null,
): Promise<{ label: string } | null> {
	const list = await gh(
		[
			"pr",
			"list",
			"--repo",
			`${owner}/${repo}`,
			"--state",
			"merged",
			"--search",
			`Reverts ${owner}/${repo}#${number}`,
			"--json",
			"number,body",
			"--limit",
			"10",
		],
		process.cwd(),
		{ timeoutMs: ASK_TIMEOUT_MS },
	).catch(() => null);
	if (list && list.exitCode === 0) {
		const rows = JSON.parse(list.stdout) as {
			number?: number;
			body?: string;
		}[];
		for (const row of Array.isArray(rows) ? rows : []) {
			const match = REVERTS_PULL.exec(row.body ?? "");
			if (
				match &&
				match[1]?.toLowerCase() === owner.toLowerCase() &&
				match[2]?.toLowerCase() === repo.toLowerCase() &&
				match[3] === number
			) {
				return { label: `${owner}/${repo}#${row.number ?? number}` };
			}
		}
	}
	if (!mergeSha) return null;
	const commits = await gh(
		["api", `repos/${owner}/${repo}/commits?per_page=20`],
		process.cwd(),
		{ timeoutMs: ASK_TIMEOUT_MS },
	).catch(() => null);
	const listed =
		commits !== null && commits.exitCode === 0 ? commits.stdout : null;
	if (listed === null) return null;
	const items = JSON.parse(listed) as {
		commit?: { message?: string };
	}[];
	const needle = mergeSha.toLowerCase();
	for (const item of Array.isArray(items) ? items : []) {
		const found = REVERTS_COMMIT.exec(item.commit?.message ?? "");
		const sha = found?.[1]?.toLowerCase();
		if (sha && needle.startsWith(sha)) return { label: found?.[1] ?? sha };
	}
	return null;
}

export function reposOf(json: string): GitHubRepo[] {
	let reply: unknown;
	try {
		reply = JSON.parse(json);
	} catch {
		return [];
	}
	if (!Array.isArray(reply)) return [];
	const rows: unknown[] = reply.flatMap((page) =>
		Array.isArray(page) ? page : [page],
	);
	const repos: GitHubRepo[] = [];
	for (const row of rows) {
		if (typeof row !== "object" || row === null) continue;
		const {
			full_name,
			description,
			private: isPrivate,
		} = row as Record<string, unknown>;
		if (typeof full_name !== "string") continue;
		repos.push({
			name: full_name,
			description: typeof description === "string" ? description : null,
			private: isPrivate === true,
		});
	}
	return repos;
}
