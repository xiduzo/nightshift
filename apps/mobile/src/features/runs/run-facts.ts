import {
	compactCount,
	costLabel,
	formatWh,
	hasEnded,
	type ItemSummary,
	type RunActions,
	type RunDetail,
	type RunStatus,
	type StepChangedFiles,
	type StepSummary,
	tokensLabel,
	tokensSplit,
	waitedText,
} from "@nightshift/client";

export type RunFact = { label: string; value: string; sub?: string };

const UNKNOWN = "—";

type Computer = Pick<RunDetail["device"], "name" | "thisDevice">;

export function computerName(device: Computer): string {
	if (device.name) return device.name;
	return device.thisDevice ? "your Host" : "another computer";
}

function costFact(
	run: Pick<
		RunDetail,
		"costUsd" | "costMissing" | "costCalls" | "costEstimated" | "metrics"
	>,
): RunFact {
	const known = costLabel(run);
	const tokens = tokensLabel(run.metrics.tokens);
	if (known === null) return { label: "Cost", value: UNKNOWN };
	const note =
		run.costMissing > 0
			? "A step did not report its cost"
			: run.costEstimated
				? "Part of it is estimated"
				: undefined;
	const sub = [tokens, note].filter(
		(part) => part !== null && part !== undefined,
	);
	return {
		label: "Cost",
		value: known,
		sub: sub.length > 0 ? sub.join(" · ") : undefined,
	};
}

export type RunEnergy = {
	wh: number;
	measuredWh: number;
	usual: number | null;
	position:
		| { kind: "typical" }
		| { kind: "above" | "below"; percent: number; marked: boolean }
		| null;
};

export function energyFact(energy: RunEnergy): RunFact {
	const { position } = energy;
	const value =
		position === null
			? `≈ ${formatWh(energy.wh)}`
			: position.kind === "typical"
				? "Typical"
				: `${position.percent}% ${position.kind === "above" ? "more" : "less"}`;
	const sub = [
		position === null ? null : `≈ ${formatWh(energy.wh)}`,
		energy.usual === null ? null : `usual ≈ ${formatWh(energy.usual)}`,
		energy.measuredWh > 0 ? `${formatWh(energy.measuredWh)} measured` : null,
	].filter((part) => part !== null);
	return {
		label: "Energy",
		value,
		sub: sub.length > 0 ? sub.join(" · ") : undefined,
	};
}

export function runFacts(
	run: Pick<
		RunDetail,
		| "createdAt"
		| "endedAt"
		| "costUsd"
		| "costMissing"
		| "costCalls"
		| "costEstimated"
		| "metrics"
	>,
	{ status, now }: { status: RunStatus; now: number },
): RunFact[] {
	const tokens = run.metrics.tokens;
	const split = tokensSplit(tokens);
	const known = costLabel(run);
	const ended = hasEnded(status);
	const end = ended ? run.endedAt : now;
	const tokenSub = [split, known].filter((part) => part !== null);
	return [
		costFact(run),
		tokens && split !== null
			? {
					label: "Tokens",
					value: compactCount(tokens.input + tokens.output),
					sub: tokenSub.join(" · "),
				}
			: { label: "Tokens", value: UNKNOWN },
		end === null
			? { label: "Length", value: UNKNOWN }
			: {
					label: "Length",
					value: waitedText(end - run.createdAt),
					sub: ended ? undefined : "So far",
				},
	];
}

export function runTimeLine(
	run: Pick<RunDetail, "createdAt" | "endedAt">,
	status: RunStatus,
	time: (epochMs: number) => string,
): string {
	if (!hasEnded(status) || run.endedAt === null) {
		return `started ${time(run.createdAt)}`;
	}
	return `ended ${time(run.endedAt)} · ran ${waitedText(run.endedAt - run.createdAt)}`;
}

export type RunLink = Pick<ItemSummary, "id" | "title" | "state" | "branch"> & {
	url: string;
};

export function runLinks(
	steps: readonly Pick<StepSummary, "items">[],
): RunLink[] {
	const links = new Map<string, RunLink>();
	for (const step of steps) {
		for (const item of step.items) {
			if (item.url === null) continue;
			links.set(item.url, {
				id: item.id,
				title: item.title,
				state: item.state,
				branch: item.branch,
				url: item.url,
			});
		}
	}
	return [...links.values()];
}

export type LinkLook = {
	pullRequest: boolean;
	number: string | null;
	site: string | null;
};

const SITES: Record<string, string> = {
	"github.com": "GitHub",
	"gitlab.com": "GitLab",
	"bitbucket.org": "Bitbucket",
};

export function linkLook(url: string): LinkLook {
	const host = /^https?:\/\/(?:www\.)?([^/:?#]+)/i
		.exec(url)?.[1]
		?.toLowerCase();
	const pull = /\/(?:pull|pulls|merge_requests|pull-requests)\/(\d+)/.exec(url);
	return {
		pullRequest: pull !== null,
		number: pull?.[1] ? `#${pull[1]}` : null,
		site: host ? (SITES[host] ?? host) : null,
	};
}

export function linkCaption(look: LinkLook): string[] {
	return [
		look.pullRequest ? "Pull request" : "Link",
		look.site ? `opens on ${look.site}` : "opens in the browser",
	];
}

export function runVerdict({
	status,
	gateQuestion,
	step,
	computer,
	notice,
	pullRequests,
}: {
	status: RunStatus;
	gateQuestion: string | null;
	step: string | null;
	computer: string;
	notice: { gist: string } | null;
	pullRequests: number;
}): string | null {
	switch (status) {
		case "waiting":
			return gateQuestion ?? "A Gate waits for an answer.";
		case "running":
			return step
				? `Now at ${step}, on ${computer}.`
				: `It starts on ${computer}.`;
		case "sleeping":
			return `It waits on ${computer} and continues by itself.`;
		case "finished":
			if (notice?.gist) return notice.gist;
			if (pullRequests === 0) return null;
			return pullRequests === 1
				? "It made 1 pull request."
				: `It made ${pullRequests} pull requests.`;
		default:
			return notice?.gist || null;
	}
}

export type RunActionKind = "stop" | "resume" | "restart" | "rerun";

export type PrimaryAction =
	| { kind: "answer"; stepId: string }
	| { kind: "stop" }
	| { kind: "resume"; label: string }
	| { kind: "rerun" }
	| { kind: "open"; url: string; label: string };

type ActionInput = {
	status: RunStatus;
	allows: Pick<RunActions, RunActionKind>;
	gate: { stepId: string } | null;
	resumeAt: string | null;
	canRestart: boolean;
	canRerun: boolean;
	links: readonly RunLink[];
};

export function primaryAction({
	status,
	allows,
	gate,
	resumeAt,
	canRerun,
	links,
}: ActionInput): PrimaryAction | null {
	const ended = hasEnded(status);
	if (!ended && gate) return { kind: "answer", stepId: gate.stepId };
	if (!ended && allows.stop) return { kind: "stop" };
	if (status === "failed" && allows.resume) {
		return { kind: "resume", label: "Retry" };
	}
	if ((status === "stopped" || status === "interrupted") && allows.resume) {
		return {
			kind: "resume",
			label: resumeAt ? `Resume at ${resumeAt}` : "Resume run",
		};
	}
	if (ended && status !== "finished" && canRerun && allows.rerun) {
		return { kind: "rerun" };
	}
	if (status === "finished") {
		for (const link of links) {
			const look = linkLook(link.url);
			if (!look.pullRequest) continue;
			return {
				kind: "open",
				url: link.url,
				label: look.number ? `Open ${look.number}` : "Open the pull request",
			};
		}
	}
	return null;
}

export function moreActions(
	input: ActionInput,
	primary: PrimaryAction | null,
): RunActionKind[] {
	const { allows } = input;
	const more: RunActionKind[] = [];
	if (allows.resume && primary?.kind !== "resume") more.push("resume");
	if (allows.rerun && input.canRerun && primary?.kind !== "rerun") {
		more.push("rerun");
	}
	if (allows.restart && input.canRestart) more.push("restart");
	if (allows.stop && primary?.kind !== "stop") more.push("stop");
	return more;
}

export function changesSummary(
	groups: readonly Pick<
		StepChangedFiles,
		"files" | "added" | "removed" | "omitted"
	>[],
): string {
	const paths = new Set(groups.flatMap((g) => g.files.map((f) => f.path)));
	const count =
		paths.size + groups.reduce((sum, group) => sum + group.omitted, 0);
	const added = groups.reduce((sum, group) => sum + group.added, 0);
	const removed = groups.reduce((sum, group) => sum + group.removed, 0);
	return `${count === 1 ? "1 file" : `${count} files`} · +${added} −${removed}`;
}

export function sizeLabel(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
