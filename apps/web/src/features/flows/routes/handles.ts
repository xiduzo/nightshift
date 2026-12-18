import type { FlowMove, FlowRoutes } from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";
import { formatSpan } from "@/shared/format";
import { median, nameOf } from "./route-facts";

export type Question = "work" | "cost" | "you";

export type Handle =
	| { kind: "move"; key: string; move: FlowMove }
	| {
			kind: "no-limit";
			key: string;
			nodeId: string;
			title: string;
			text: string;
			action: string;
			minutes: number;
	  }
	| {
			kind: "cleaner-wait";
			key: string;
			title: string;
			text: string;
			action: string;
			minutes: number;
	  };

export type Handles = Record<Question, Handle[]>;

export type ScheduledStarts = { starting: number; waiting: number };

const QUESTION: Record<FlowMove["kind"], Question> = {
	edge: "work",
	loopLimit: "work",
	setup: "work",
	endsRuns: "work",
	guard: "work",
	stalled: "work",
	unsure: "work",
	late: "work",
	loop: "cost",
	sameQuestion: "cost",
	nothing: "cost",
	sameAnswer: "you",
	notes: "you",
	noAnswer: "you",
	wait: "you",
	rate: "you",
};

const LIMITS = [5, 15, 30, 60, 120, 240, 480, 1440] as const;
const ENOUGH = 5;
const LONG_MS = 10 * 60_000;
const TAIL = 4;
const COVER = 0.98;
const CLEANER_SHARE = 0.5;

const LIMITED: ReadonlySet<FlowNode["type"]> = new Set([
	"agent",
	"command",
	"call",
	"wait",
	"tool",
]);

export function handlesOf(
	flow: Flow,
	routes: FlowRoutes,
	moves: readonly FlowMove[],
	cleaner: { starts: ScheduledStarts; minutes: number } | null,
): Handles {
	const handles: Handles = { work: [], cost: [], you: [] };
	for (const move of moves)
		handles[QUESTION[move.kind]].push({
			kind: "move",
			key: `${move.kind}:${"nodeId" in move ? (move.nodeId ?? "") : ""}`,
			move,
		});
	for (const node of flow.nodes) {
		const facts = routes.stations[node.id];
		const look = facts && noLimit(node, facts);
		if (look) handles.work.push(look);
	}
	const wait = cleaner && cleanerWait(routes, cleaner.starts, cleaner.minutes);
	if (wait) handles.cost.unshift(wait);
	return handles;
}

export function handleMarks(handles: Handles): ReadonlySet<string> {
	const marks = new Set<string>();
	for (const handle of Object.values(handles).flat()) {
		if (handle.kind === "no-limit") marks.add(`no-limit:${handle.nodeId}`);
		if (handle.kind === "move" && handle.move.kind === "sameAnswer")
			marks.add(`same-answer:${handle.move.nodeId}`);
	}
	return marks;
}

function noLimit(
	node: FlowNode,
	facts: FlowRoutes["stations"][string],
): Handle | null {
	if (facts.visits < ENOUGH) return null;
	if (!LIMITED.has(node.type) || node.timeoutMinutes !== undefined) return null;
	const usual = median(facts.ms);
	const longest = Math.max(0, ...facts.ms);
	if (usual === null || longest < LONG_MS || longest < usual * TAIL)
		return null;
	const minutes = limitCovering(facts.ms);
	if (minutes === null) return null;
	return {
		kind: "no-limit",
		key: `no-limit:${node.id}`,
		nodeId: node.id,
		title: `${nameOf(node)} has no time limit`,
		text: `It usually takes ${formatSpan(usual)}. One took ${formatSpan(longest)}.`,
		action: `Set ${formatSpan(minutes * 60_000)}`,
		minutes,
	};
}

function cleanerWait(
	routes: FlowRoutes,
	starts: ScheduledStarts,
	minutes: number,
): Handle | null {
	const known = routes.cleaner;
	if (starts.starting === 0 || starts.waiting === starts.starting) return null;
	if (!known || known.of < ENOUGH || known.in / known.of >= CLEANER_SHARE)
		return null;
	const span = formatSpan(minutes * 60_000);
	return {
		kind: "cleaner-wait",
		key: "cleaner-wait",
		title: "Wait for a cleaner hour",
		text: `${known.of - known.in} of ${known.of} runs started outside a cleaner hour. A scheduled start can wait up to ${span} for one.`,
		action: `Wait up to ${span}`,
		minutes,
	};
}

export function limitCovering(ms: readonly number[]): number | null {
	if (ms.length === 0) return null;
	const longest = Math.max(...ms);
	return (
		LIMITS.find((minutes) => {
			const limit = minutes * 60_000;
			if (limit >= longest) return false;
			const covered = ms.filter((value) => value <= limit).length;
			return covered / ms.length >= COVER;
		}) ?? null
	);
}
