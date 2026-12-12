import type { RunAction, RunActions } from "@nightshift/engine/run-status";
import type {
	RunDetail,
	RunResult,
	RunStatus,
	RunSummary,
	StepSummary,
	WaitEvent,
} from "../types";
import { actedRunStatus, type RunActing, runActions, whyNot } from "./actions";
import { flowUnreadWords } from "./flow-unread";
import { type RunStatusView, statusOf } from "./status";

export type RunWait = Pick<
	Extract<WaitEvent, { type: "wait" }>,
	"reason" | "until" | "message" | "signal"
>;

export type RunLive = {
	status?: RunStatus | null;
	steps?: readonly StepSummary[];
	wait?: RunWait | null;
	acting?: RunActing;
	report?: boolean;
};

export type NoticePart = string | { code: string } | { time: number };

export type NoticeKind =
	| "answer-sent"
	| "gate"
	| "signal"
	| "wait"
	| "sleep"
	| "done"
	| "nothing-to-do"
	| "ended-failed"
	| "failed"
	| "interrupted"
	| "stopped";

export type NoticeAction =
	| "answer"
	| "open-inbox"
	| "send-signal"
	| "wake"
	| "read-report";

export type RunNotice = {
	kind: NoticeKind;
	title: NoticePart[];
	gist: string;
	body: NoticePart[];
	actions: NoticeAction[];
	resumable: boolean;
	wakeAt: number | null;
	signal: string | null;
};

export type RunNow = RunStatusView & {
	status: RunStatus;
	result: RunResult | null;
	allows: RunActions;
	whyNot: Readonly<Record<RunAction, string | null>>;
	gate: StepSummary | null;
	notice: RunNotice | null;
};

type RunRead = Pick<
	RunSummary,
	"status" | "result" | "reason" | "walker" | "wakeAt" | "signal"
> &
	Partial<Pick<RunDetail, "commands" | "steps" | "flowUnread">>;

const NEEDS_FLOW: readonly RunAction[] = ["resume", "restart", "rerun"];

function allowedOf(run: RunRead, status: RunStatus): RunActions {
	return {
		...runActions(status, run.walker.thisDevice, run.result),
		...(run.flowUnread ? { resume: false, restart: false, rerun: false } : {}),
	};
}

export function walkerName(walker: Pick<RunSummary["walker"], "name">): string {
	return walker.name ?? "another device";
}

export function runNow(run: RunRead, live: RunLive = {}): RunNow {
	const own = live.status ?? run.status;
	const here = run.walker.thisDevice;
	const shown = actedRunStatus(
		{ status: own, result: run.result, walkedHere: here },
		live.acting ?? null,
	);
	const unread = flowUnreadWords(run);
	const allows = allowedOf(run, own);
	const actions = Object.keys(allows) as RunAction[];
	const gate =
		shown.status === "waiting"
			? (openGates(live.steps ?? run.steps ?? [])[0] ?? null)
			: null;
	return {
		...statusOf(shown),
		status: shown.status,
		result: shown.result,
		allows,
		whyNot: Object.fromEntries(
			actions.map((action) => [
				action,
				unread && NEEDS_FLOW.includes(action)
					? `${unread.title}. ${unread.body}`
					: whyNot(action, own, here, run.result),
			]),
		) as Record<RunAction, string | null>,
		gate,
		notice: noticeOf(run, shown.status, {
			gate,
			wait: live.wait ?? null,
			report: live.report ?? false,
		}),
	};
}

export function openGates<
	T extends Pick<StepSummary, "gate" | "endedAt" | "startedAt">,
>(steps: readonly T[]): T[] {
	return steps
		.filter((step) => step.gate !== null && step.endedAt === null)
		.sort((a, b) => a.startedAt - b.startedAt);
}

const SLEEP_REASON: Record<RunWait["reason"], string> = {
	"usage-limit": "The agent hit its usage limit.",
	network: "The network is down.",
	duration: "The flow waits a while.",
	time: "The flow waits for a time.",
	command: "The flow waits for a command to pass.",
	signal: "The flow waits for a signal.",
	any: "The flow waits for a signal or a command to pass.",
	url: "The flow waits for a URL to answer.",
	"device-offline": "The device of the next step is offline.",
	lease: "The flow waits for a lease another run holds.",
};

function isNodeWait(reason: RunWait["reason"]): boolean {
	return (
		reason !== "usage-limit" &&
		reason !== "network" &&
		reason !== "device-offline"
	);
}

function sleepTail(wait: RunWait | null): string {
	if (wait?.reason === "command" || wait?.reason === "any") {
		return "It tries the command again";
	}
	if (wait?.reason === "device-offline")
		return "It looks for the device each minute";
	return wait && isNodeWait(wait.reason)
		? "It continues"
		: "It continues where it stopped";
}

function firstLine(text: string | null | undefined): string | undefined {
	return text
		?.split("\n")
		.find((line) => line.trim())
		?.trim();
}

function notice(
	kind: NoticeKind,
	title: NoticePart[],
	gist: string,
	body: NoticePart[],
	more: Partial<RunNotice> = {},
): RunNotice {
	return {
		kind,
		title,
		gist,
		body,
		actions: [],
		resumable: false,
		wakeAt: null,
		signal: null,
		...more,
	};
}

function noticeOf(
	run: RunRead,
	status: RunStatus,
	{
		gate,
		wait,
		report,
	}: { gate: StepSummary | null; wait: RunWait | null; report: boolean },
): RunNotice | null {
	const allows = allowedOf(run, status);
	switch (status) {
		case "waiting": {
			if (!gate) return null;
			const elsewhere = run.walker.thisDevice ? null : walkerName(run.walker);
			if (
				elsewhere &&
				(run.commands ?? []).some((command) => command.kind === "gate.resolve")
			) {
				return notice(
					"answer-sent",
					["Answer sent"],
					`It applies when ${elsewhere} is online.`,
					[
						`Your answer is on its way to ${elsewhere}. The run continues when ${elsewhere} is online.`,
					],
				);
			}
			const signal = allows.signal
				? (run.signal ?? wait?.signal ?? null)
				: null;
			if (gate.gate?.answerQueued) {
				return notice(
					"answer-sent",
					["Answer sent"],
					"The Gate takes it when the other branch's step ends.",
					[
						"Your answer is on its way to the Gate ",
						{ code: gate.nodeId },
						". The Gate takes it when the step on another branch of the run ends.",
					],
				);
			}
			return notice(
				"gate",
				["Waiting for your answer"],
				`At the Gate ${gate.nodeId}`,
				[
					"The run waits at the Gate ",
					{ code: gate.nodeId },
					" until someone answers it.",
					...(signal !== null
						? [
								" A step beside it waits for the signal ",
								{ code: signal },
								". Send it here, or from another system through the API.",
							]
						: []),
				],
				{
					actions:
						signal !== null
							? ["answer", "open-inbox", "send-signal"]
							: ["answer", "open-inbox"],
					signal,
				},
			);
		}
		case "sleeping": {
			const until = run.wakeAt ?? wait?.until ?? null;
			const signal = run.signal ?? wait?.signal ?? null;
			const at: NoticePart[] = until !== null ? [{ time: until }] : [];
			if (signal !== null) {
				return notice(
					"signal",
					["Waiting for signal ", { code: signal }],
					`Send ${signal} to continue.`,
					[
						"The flow continues when the run gets the signal ",
						{ code: signal },
						...(at.length > 0 ? [", or times out at ", ...at] : []),
						". Send it here, or from another system through the API.",
					],
					{ actions: ["send-signal"], wakeAt: until, signal },
				);
			}
			const reason = wait ? SLEEP_REASON[wait.reason] : "The run sleeps.";
			const nodeWait = wait ? isNodeWait(wait.reason) : false;
			return notice(
				nodeWait ? "wait" : "sleep",
				[nodeWait ? "Waiting" : "Sleeping"],
				reason,
				[
					`${reason} ${sleepTail(wait)}`,
					...(at.length > 0
						? [wait?.reason === "device-offline" ? ", until " : " at ", ...at]
						: []),
					".",
					...(wait?.message ? [`\n${wait.message}`] : []),
				],
				{ actions: allows.resume ? ["wake"] : [], wakeAt: until },
			);
		}
		case "finished":
		case "failed":
		case "interrupted":
		case "stopped": {
			const read: NoticeAction[] = report ? ["read-report"] : [];
			const ended = endedNotice(run, status, allows.resume);
			if (ended) return { ...ended, actions: read };
			if (!report || status !== "finished") return null;
			return finishedNotice(run.result, "The run wrote a report.", [], read);
		}
		default:
			return null;
	}
}

function finishedNotice(
	result: RunResult | null,
	gist: string,
	body: NoticePart[],
	actions: NoticeAction[] = [],
): RunNotice {
	const { key, word } = statusOf({ status: "finished", result });
	return key === "nothing-to-do"
		? notice("nothing-to-do", [word], gist, body, { actions })
		: notice("done", ["Done"], gist, body, { actions });
}

function endedNotice(
	run: Pick<RunRead, "reason" | "result" | "flowUnread">,
	status: "finished" | "failed" | "interrupted" | "stopped",
	resume: boolean,
): RunNotice | null {
	const resumeHere = "Resume it to continue.";
	const continueHere = "Resume it to continue where it stopped.";
	switch (status) {
		case "finished": {
			if (!run.result || !run.reason) return null;
			return finishedNotice(run.result, firstLine(run.reason) ?? "", [
				run.reason,
			]);
		}
		case "failed":
			if (run.result === "failed") {
				return notice(
					"ended-failed",
					["The flow ended as failed"],
					firstLine(run.reason) ?? "Run it again from a step.",
					[
						`${run.reason ?? "The flow chose to end the run here as failed."}\nFix what it found, then run it again from a step.`,
					],
				);
			}
			return notice(
				"failed",
				["The run failed"],
				firstLine(run.reason) ?? resumeHere,
				[run.reason ?? `The run failed. ${resumeHere}`],
				{ resumable: resume },
			);
		case "interrupted":
			return notice(
				"interrupted",
				["The run was interrupted"],
				firstLine(run.reason) ?? "Night Shift stopped during this run.",
				[
					run.flowUnread && run.reason
						? run.reason
						: `${run.reason ?? "Night Shift stopped during this run."} ${continueHere}`,
				],
				{ resumable: resume },
			);
		case "stopped":
			return notice(
				"stopped",
				["The run stopped"],
				firstLine(run.reason) ?? resumeHere,
				[run.reason ?? `The run stopped before its end. ${continueHere}`],
				{ resumable: resume },
			);
	}
}
