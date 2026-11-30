import { z } from "zod";
import { isRecord } from "../../json";
import { type NodeCheck, nodeBase } from "../base";
import {
	type BuiltInOutcome,
	checkOptions,
	type NodeDefinition,
	type Option,
	option,
	type Position,
	takesNoValue,
} from "../definition";
import { labelSchema, secretNamesIn } from "../names";
import { requestHeadersSchema } from "../profile";

const waitCommandFields = {
	command: z.string().min(1),
	everyMinutes: z.number().int().positive(),
};

const waitSignalFields = {
	name: labelSchema,
	key: z.string().min(1).optional(),
};

export const waitUntilSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("duration"),
		minutes: z.number().int().positive(),
	}),
	z.object({ kind: z.literal("time"), at: z.string().min(1) }),
	z.object({ kind: z.literal("command"), ...waitCommandFields }),
	z.object({ kind: z.literal("signal"), ...waitSignalFields }),
	z.object({
		kind: z.literal("any"),
		signal: z.object(waitSignalFields),
		command: z.object(waitCommandFields),
	}),
	z.object({
		kind: z.literal("url"),
		url: z.string().min(1),
		everyMinutes: z.number().int().positive(),
		headers: requestHeadersSchema.optional(),
	}),
]);
export type WaitUntil = z.infer<typeof waitUntilSchema>;

export type WaitCommand = { command: string; everyMinutes: number };
type WaitSignal = { name: string; key?: string };

export function waitCommandOf(until: WaitUntil): WaitCommand | null {
	if (until.kind === "command") return until;
	if (until.kind === "any") return until.command;
	return null;
}

export function waitUrlOf(
	until: WaitUntil,
): Extract<WaitUntil, { kind: "url" }> | null {
	return until.kind === "url" ? until : null;
}

export function waitSecrets(until: WaitUntil): string[] {
	const url = waitUrlOf(until);
	if (url === null) return [];
	return [url.url, ...Object.values(url.headers ?? {})].flatMap(secretNamesIn);
}

export function waitSignalOf(until: WaitUntil): WaitSignal | null {
	if (until.kind === "signal") return until;
	if (until.kind === "any") return until.signal;
	return null;
}

export const waitNodeSchema = z.object({
	...nodeBase,
	type: z.literal("wait"),
	until: waitUntilSchema,
	outcomes: z.array(option).min(1).optional(),
});
export type WaitNode = z.infer<typeof waitNodeSchema>;

export const WAIT_OUTCOMES = ["done", "timeout"] as const;

export function waitOutcomes(node: Pick<WaitNode, "outcomes">): Option[] {
	return node.outcomes ?? [];
}

export function signalRules(
	node: Pick<WaitNode, "outcomes">,
): { outcome: string; when: string }[] {
	return waitOutcomes(node).flatMap((outcome) =>
		outcome.when === undefined || outcome.when.trim() === ""
			? []
			: [{ outcome: outcome.name, when: outcome.when }],
	);
}

export function isOwnWaitOutcome(
	node: Pick<WaitNode, "outcomes">,
	outcome: string,
): boolean {
	return waitOutcomes(node).some((own) => own.name === outcome);
}

export function commandWaitOutcome(
	node: Pick<WaitNode, "outcomes">,
	exitCode: number | null,
	data: unknown,
): { kind: "outcome"; outcome: string } | { kind: "again"; picked?: string } {
	if (exitCode !== 0) return { kind: "again" };
	const picked = isRecord(data) ? data.outcome : undefined;
	if (typeof picked !== "string") return { kind: "outcome", outcome: "done" };
	if (isOwnWaitOutcome(node, picked)) {
		return { kind: "outcome", outcome: picked };
	}
	if (node.outcomes === undefined) return { kind: "outcome", outcome: "done" };
	return { kind: "again", picked };
}

export const waitOutputFields = [
	"outcome",
	"waited_minutes",
	"log_tail",
	"data",
	"visit",
] as const;

export function checkWaitNode(node: WaitNode, check: NodeCheck): void {
	const until = node.until;
	checkWaitOutcomes(node, check);
	if (until.kind === "time") check.template(until.at, "time");
	const signal = waitSignalOf(until);
	if (signal?.key !== undefined) check.template(signal.key, "key");
	const polled = waitCommandOf(until);
	if (polled) {
		check.commandTemplate(polled.command, "command");
		if (
			node.timeoutMinutes !== undefined &&
			node.timeoutMinutes <= polled.everyMinutes
		) {
			check.error(
				`Wait node "${node.id}" runs its command every ${polled.everyMinutes} min but times out after ${node.timeoutMinutes} min. Give it a longer timeout than the interval.`,
			);
		}
	}
	const url = waitUrlOf(until);
	if (url) {
		check.template(url.url, "URL");
		for (const [name, value] of Object.entries(url.headers ?? {})) {
			check.template(value, `header "${name}"`);
		}
		if (!/^(https?:\/\/|\{\{|\$\{)/i.test(url.url.trim())) {
			check.error(
				`Wait node "${node.id}": the URL must start with http:// or https://, for example https://status.example.com/job/42.`,
			);
		}
		if (
			node.timeoutMinutes !== undefined &&
			node.timeoutMinutes <= url.everyMinutes
		) {
			check.error(
				`Wait node "${node.id}" asks its URL every ${url.everyMinutes} min but times out after ${node.timeoutMinutes} min. Give it a longer timeout than the interval.`,
			);
		}
	}
}

function checkWaitOutcomes(node: WaitNode, check: NodeCheck): void {
	if (node.outcomes === undefined) return;
	const kind = node.until.kind;
	if (kind === "duration" || kind === "time") {
		check.error(
			`Wait node "${node.id}" lists outcomes, but only a command, a signal or a URL can pick one. Remove the outcomes, or wait for one of those.`,
		);
		return;
	}
	const names = waitOutcomes(node).map((outcome) => outcome.name);
	const builtIn: readonly string[] = WAIT_OUTCOMES;
	for (const outcome of waitOutcomes(node)) {
		if (builtIn.includes(outcome.name)) {
			check.error(
				`Wait node "${node.id}" lists the outcome "${outcome.name}", which every Wait has. Give it another name.`,
			);
		}
		const when = outcome.when?.trim() ?? "";
		if (kind === "command" && when !== "") {
			check.error(
				`Wait node "${node.id}" has a rule on "${outcome.name}", but its command picks the outcome. Remove the rule.`,
			);
		} else if (kind === "signal" && when === "") {
			check.warning(
				`Wait node "${node.id}" has no rule for "${outcome.name}": a signal never ends the wait there. Give it a rule.`,
			);
		} else if (kind === "url" && when === "") {
			check.warning(
				`Wait node "${node.id}" has no rule for "${outcome.name}": an answer never ends the wait there. Give it a rule.`,
			);
		} else if (kind === "url") {
			check.dataRule(when, `The rule of "${outcome.name}" of "${node.id}"`);
		} else if (when !== "") {
			check.eventRule(when, `The rule of "${outcome.name}" of "${node.id}"`);
		}
	}
	checkOptions(
		node.id,
		names.filter((name) => !builtIn.includes(name)),
		{ title: "Wait", kind: "outcome", picker: "the wait ends on" },
		() => false,
		check,
	);
}

export function waitNode(id: string, position: Position): WaitNode {
	return {
		id,
		type: "wait",
		position,
		until: { kind: "duration", minutes: 15 },
	};
}

export const waitDefinition = {
	type: "wait",
	label: "Wait",
	family: "hold",
	standsIn: true,
	outcomes: (node) => [
		...waitOutcomes(node).map((outcome) => outcome.name),
		...(["done", "timeout"] satisfies BuiltInOutcome[]),
	],
	outcomeColor: (node, outcome) =>
		waitOutcomes(node).find((own) => own.name === outcome)?.color,
	outputFields: waitOutputFields,
	check: checkWaitNode,
	texts: [
		{ at: "until.at" },
		{ at: "until.key" },
		{ at: "until.signal.key" },
		{ at: "until.command", kind: "command" },
		{ at: "until.command.command", kind: "command" },
		{ at: "until.url" },
		{ at: "until.headers{}" },
	],
	plain: ["outcomes[].description", "outcomes[].when"],
	secrets: (node) => waitSecrets(node.until),
	endsFlow: (node, outcome) =>
		outcome === "pass" || outcome === "done" || isOwnWaitOutcome(node, outcome),
	endedLabel: (node, outcome) =>
		isOwnWaitOutcome(node, outcome) ? outcome : "",
	touchesDevice: (node) =>
		waitCommandOf(node.until) !== null || waitUrlOf(node.until) !== null,
	typedOutputField: () => null,
	mainOutputField: (node) =>
		node.until.kind === "command"
			? "log_tail"
			: node.until.kind === "duration" || node.until.kind === "time"
				? "waited_minutes"
				: "data",
	newNodes: { wait: { id: "wait", takes: "nothing", create: waitNode } },
	takeValue: takesNoValue,
	sample: {
		id: "cool_down",
		type: "wait",
		position: { x: 0, y: 0 },
		until: { kind: "duration", minutes: 10 },
	},
} satisfies NodeDefinition<WaitNode, z.input<typeof waitNodeSchema>>;
