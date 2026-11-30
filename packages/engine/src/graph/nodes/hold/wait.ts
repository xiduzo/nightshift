import {
	acceptsValue,
	commandWaitOutcome,
	type JsonValue,
	renderCommand,
	renderTemplate,
	signalOutcome,
	signalRules,
	type WaitCommand,
	type WaitNode,
	type WaitUntil,
	waitCommandOf,
	waitSignalOf,
	waitUrlOf,
} from "@nightshift/flows";
import { iso, nextClockTime, parseInstant } from "@nightshift/time";

import { runCommand, tailOf } from "../../../device";
import type { StepOutputs } from "../../../log";
import {
	endedAtReason,
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
} from "../../context";
import { heldStep } from "../../position";
import type { PendingWait } from "../../state";
import {
	type BodyResult,
	type OwnWait,
	pendingWaitOf,
	RESUME_RULES,
	runStep,
	type StepHandle,
} from "../../step";

import { shownUrl, statusLine, urlWaitRequest } from "../do";

export function waitStepNode(node: WaitNode, ctx: StepContext): NodeAction {
	return (state, config) => {
		const pending = pendingWaitOf(heldStep(state, node.id));
		return runStep(ctx, node, state, config, {
			rules: WAIT.resumeRules(node),
			outputs: (step) =>
				pending
					? waitedOutputs(ctx, node, step, pending)
					: { visit: step.visit },
			body: (step) =>
				pending
					? continueWait(ctx, node, step, pending)
					: startWait(ctx, node, step),
		});
	};
}

export const WAIT: NodeKind<WaitNode> = {
	...PLAIN_KIND,
	type: "wait",
	make: waitStepNode,
	works: (node) =>
		waitCommandOf(node.until)
			? "worktree"
			: waitUrlOf(node.until)
				? "device"
				: null,
	resumeRules: () => RESUME_RULES.wait,
	aux: () => [{ kind: "wait" }],
	endSentence: (node, outcome) =>
		outcome === "pass" || outcome === "done"
			? null
			: endedAtReason(node, outcome),
	logsCommandOutput: (node) => waitCommandOf(node.until) !== null,
	timeBudget: () => ({ timeoutMinutes: undefined, idleMinutes: undefined }),
};

async function waitedOutputs(
	ctx: StepContext,
	node: WaitNode,
	step: StepHandle,
	pending: PendingWait,
): Promise<StepOutputs> {
	const waited = Math.round((ctx.now() - pending.streak.since) / ctx.minuteMs);
	const outputs: StepOutputs = { visit: step.visit, waited_minutes: waited };
	if (waitCommandOf(node.until)) outputs.log_tail = await lastTail(ctx, step);
	return outputs;
}

async function startWait(
	ctx: StepContext,
	node: WaitNode,
	step: StepHandle,
): Promise<BodyResult> {
	const now = ctx.now();
	const until = node.until;
	const deadline = deadlineOf(node, now, ctx.minuteMs);
	const outputs: StepOutputs = { visit: step.visit, waited_minutes: 0 };
	switch (until.kind) {
		case "duration":
			return sleep(node, {
				until: now + until.minutes * ctx.minuteMs,
				deadline,
				message: `Waits ${until.minutes} min.`,
			});
		case "time": {
			const text = renderTemplate(until.at, step.tctx).trim();
			const at = parseTime(text, now);
			if (at === null) {
				return {
					kind: "end",
					outcome: "error",
					outputs,
					error: `The time "${text}" is not valid. Write a date and time like 2026-10-18T07:00, or a time like 07:00.`,
				};
			}
			return sleep(node, {
				until: at,
				deadline,
				message: `Waits until ${iso(at)}.`,
			});
		}
		default:
			return pollOrWait(ctx, node, step, outputs, deadline);
	}
}

async function continueWait(
	ctx: StepContext,
	node: WaitNode,
	step: StepHandle,
	pending: PendingWait,
): Promise<BodyResult> {
	const now = ctx.now();
	const until = node.until;
	const since = pending.streak.since;
	const deadline = deadlineOf(node, since, ctx.minuteMs);
	const outputs = await waitedOutputs(ctx, node, step, pending);
	const end = (outcome: string): BodyResult => ({
		kind: "end",
		outcome,
		outputs,
		error: null,
	});

	if (step.signal.aborted) return { kind: "aborted", outputs };
	const signal = waitSignalOf(until);
	if (signal && pending.signal === signal.name) {
		const data = pending.signalData;
		const picked = await signalPick(node, data);
		if (picked !== null) {
			if (data !== undefined) outputs.data = data;
			return end(picked);
		}
		if (deadline === null || now < deadline) {
			const polled = waitCommandOf(until);
			const due =
				polled === null
					? null
					: pending.until !== null && pending.until > now
						? pending.until
						: now + polled.everyMinutes * ctx.minuteMs;
			return sleep(node, ownWait(ctx, node, step, deadline, due, null));
		}
	}
	if (deadline !== null && now >= deadline) return end("timeout");
	switch (until.kind) {
		case "duration":
		case "time":
			return end("done");
		default:
			return pollOrWait(ctx, node, step, outputs, deadline);
	}
}

async function signalPick(
	node: WaitNode,
	data: JsonValue | undefined,
): Promise<string | null> {
	const rules = signalRules(node);
	if (data === undefined || rules.length === 0) return "done";
	return signalOutcome(rules, data);
}

async function pollOrWait(
	ctx: StepContext,
	node: WaitNode,
	step: StepHandle,
	outputs: StepOutputs,
	deadline: number | null,
): Promise<BodyResult> {
	const url = waitUrlOf(node.until);
	if (url !== null) {
		const asked = await askUrl(node, step, url, outputs);
		if (asked.kind !== "again") return asked;
		const minutes = url.everyMinutes;
		return sleep(node, {
			until: ctx.now() + minutes * ctx.minuteMs,
			deadline,
			message: `${asked.why} Asks again in ${minutes} min.`,
		});
	}
	const polled = waitCommandOf(node.until);
	if (polled === null) {
		return sleep(node, ownWait(ctx, node, step, deadline, null, null));
	}
	const result = await poll(ctx, node, step, polled, outputs);
	if (result.kind !== "again") return result;
	const due = ctx.now() + polled.everyMinutes * ctx.minuteMs;
	return sleep(node, ownWait(ctx, node, step, deadline, due, result));
}

function ownWait(
	ctx: StepContext,
	node: WaitNode,
	step: StepHandle,
	deadline: number | null,
	due: number | null,
	again: Again | null,
): Omit<OwnWait, "reason"> {
	const signal = waitSignalOf(node.until);
	const parts: string[] = [];
	let signalFields: Pick<OwnWait, "signal" | "signalKey" | "signalRules"> = {};
	if (signal) {
		const key =
			signal.key === undefined
				? undefined
				: renderTemplate(signal.key, step.tctx).trim();
		const rules = signalRules(node);
		parts.push(
			key === undefined
				? `Waits for the signal "${signal.name}".`
				: `Waits for the signal "${signal.name}" with the key "${key}".`,
		);
		signalFields = {
			signal: signal.name,
			...(key === undefined ? {} : { signalKey: key }),
			...(rules.length === 0 ? {} : { signalRules: rules }),
		};
	}
	if (due !== null) {
		const minutes = Math.max(1, Math.ceil((due - ctx.now()) / ctx.minuteMs));
		parts.push(againMessage(again, minutes));
	}
	return {
		until: due,
		deadline,
		message: parts.join(" "),
		...signalFields,
	};
}

type AskAgain = { kind: "again"; why: string };

function sentence(text: string): string {
	const trimmed = text.trim();
	const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
	return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

async function askUrl(
	node: WaitNode,
	step: StepHandle,
	url: Extract<WaitUntil, { kind: "url" }>,
	outputs: StepOutputs,
): Promise<BodyResult | AskAgain> {
	const input = urlWaitRequest(url.url, url.headers, step.tctx, step.signal);
	step.record(null, {
		type: "web-request",
		method: "GET",
		url: shownUrl(input),
	});
	const result = await step.device.request(input);
	if (step.signal.aborted) return { kind: "aborted", outputs };
	if (result.kind === "refused") {
		return { kind: "end", outcome: "error", outputs, error: result.message };
	}
	if (result.kind === "failed") {
		step.record(null, {
			type: "web-response",
			status: null,
			text: result.message,
			bytes: null,
		});
		return { kind: "again", why: sentence(result.message) };
	}
	const { response } = result;
	step.record(null, {
		type: "web-response",
		status: response.status,
		text: response.statusText,
		bytes: response.bytes,
	});
	if (response.status < 200 || response.status >= 300) {
		return {
			kind: "again",
			why: `The URL answered ${statusLine(response)}.`,
		};
	}
	const picked = await dataPick(node, response.body);
	if (picked === null) {
		return { kind: "again", why: "The answer matched no rule." };
	}
	return {
		kind: "end",
		outcome: picked,
		outputs: { ...outputs, data: response.body },
		error: null,
	};
}

async function dataPick(
	node: WaitNode,
	data: JsonValue,
): Promise<string | null> {
	const rules = signalRules(node);
	if (rules.length === 0) return "done";
	for (const rule of rules) {
		try {
			if (await acceptsValue(rule.when, data)) return rule.outcome;
		} catch {}
	}
	return null;
}

type Again = {
	kind: "again";
	logTail: string;
	picked?: string;
	notJson?: boolean;
};

function againMessage(again: Again | null, everyMinutes: number): string {
	if (again?.notJson) {
		return `The data the command wrote is not valid JSON. Tries again in ${everyMinutes} min.`;
	}
	if (again?.picked !== undefined) {
		return `The command picked "${again.picked}", which is not an outcome of this Wait. Tries again in ${everyMinutes} min.`;
	}
	return `The command did not pass yet. Tries again in ${everyMinutes} min.`;
}

async function poll(
	ctx: StepContext,
	node: WaitNode,
	step: StepHandle,
	until: WaitCommand,
	outputs: StepOutputs,
): Promise<BodyResult | Again> {
	const { command, env } = renderCommand(until.command, step.tctx);
	step.record(null, { type: "command-start", command });
	const result = await runCommand(step.device, {
		command,
		cwd: step.worktree,
		env,
		outputFile: true,
		logPath: ctx.log.files(ctx.run.id).commandLog(step.stepId),
		signal: step.signal,
		onOutput: (stream, text) =>
			step.record(null, { type: "command-output", stream, text }),
	});
	step.record(null, { type: "command-exit", exitCode: result.exitCode });
	const withTail: StepOutputs = { ...outputs, log_tail: result.logTail };
	if (step.signal.aborted) return { kind: "aborted", outputs: withTail };
	if (result.spawnError) {
		return {
			kind: "end",
			outcome: "error",
			outputs: withTail,
			error: `The command could not start: ${result.spawnError}`,
		};
	}
	const written = result.output?.trim() ?? "";
	if (written !== "") {
		try {
			withTail.data = JSON.parse(written) as JsonValue;
		} catch {
			if (node.outcomes !== undefined) {
				return { kind: "again", logTail: result.logTail, notJson: true };
			}
		}
	}
	const picked = commandWaitOutcome(node, result.exitCode, withTail.data);
	if (picked.kind === "outcome") {
		return {
			kind: "end",
			outcome: picked.outcome,
			outputs: withTail,
			error: null,
		};
	}
	return {
		kind: "again",
		logTail: result.logTail,
		...(picked.picked === undefined ? {} : { picked: picked.picked }),
	};
}

function sleep(node: WaitNode, wait: Omit<OwnWait, "reason">): BodyResult {
	return { kind: "sleep", reason: node.until.kind, ...wait };
}

async function lastTail(ctx: StepContext, step: StepHandle): Promise<string> {
	const file = Bun.file(ctx.log.files(ctx.run.id).commandLog(step.stepId));
	return (await file.exists()) ? tailOf(await file.text()) : "";
}

function deadlineOf(
	node: WaitNode,
	since: number,
	minuteMs: number,
): number | null {
	return node.timeoutMinutes === undefined
		? null
		: since + node.timeoutMinutes * minuteMs;
}

const CLOCK_TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function parseTime(text: string, now: number): number | null {
	const clock = CLOCK_TIME.exec(text);
	if (clock) return nextClockTime(now, Number(clock[1]), Number(clock[2]));
	if (!/\d{4}-\d{2}-\d{2}/.test(text)) return null;
	const parsed = parseInstant(text);
	return Number.isNaN(parsed) ? null : parsed;
}
