import type { FlowRoutes } from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";
import { formatSpan } from "@/shared/format";
import { average, median, nameOf } from "./route-facts";

export type WorthALook =
	| {
			kind: "same-answer";
			nodeId: string;
			title: string;
			text: string;
			action: string;
	  }
	| {
			kind: "no-limit";
			nodeId: string;
			title: string;
			text: string;
			action: string;
			minutes: number;
	  };

const LIMITS = [5, 15, 30, 60, 120, 240, 480, 1440] as const;
const SAME_SHARE = 0.8;
const ENOUGH = 5;
const LONG_MS = 10 * 60_000;
const TAIL = 4;
const COVER = 0.98;

const LIMITED: ReadonlySet<FlowNode["type"]> = new Set([
	"agent",
	"command",
	"call",
	"wait",
	"tool",
]);

export function worthALook(flow: Flow, routes: FlowRoutes): WorthALook[] {
	return flow.nodes.flatMap((node) => {
		const facts = routes.stations[node.id];
		if (!facts || facts.visits < ENOUGH) return [];
		return [sameAnswer(node, facts), noLimit(node, facts)].filter(
			(look): look is WorthALook => look !== null,
		);
	});
}

function sameAnswer(
	node: FlowNode,
	facts: FlowRoutes["stations"][string],
): WorthALook | null {
	if (node.type !== "decision" || node.by !== "person") return null;
	const answers = Object.entries(facts.outcomes).sort((a, b) => b[1] - a[1]);
	const total = answers.reduce((sum, [, count]) => sum + count, 0);
	const [top] = answers;
	if (!top || total < ENOUGH || top[1] / total < SAME_SHARE) return null;
	const wait = average(facts.ms);
	return {
		kind: "same-answer",
		nodeId: node.id,
		title: `You chose ${top[0]} ${top[1]} of ${total} times`,
		text:
			wait === null
				? `A rule could pick ${top[0]} for you.`
				: `${nameOf(node)} waits ${formatSpan(wait)} on average. A rule could pick ${top[0]} for you.`,
		action: "Try a rule",
	};
}

function noLimit(
	node: FlowNode,
	facts: FlowRoutes["stations"][string],
): WorthALook | null {
	if (!LIMITED.has(node.type) || node.timeoutMinutes !== undefined) return null;
	const usual = median(facts.ms);
	const longest = Math.max(0, ...facts.ms);
	if (usual === null || longest < LONG_MS || longest < usual * TAIL)
		return null;
	const minutes = limitCovering(facts.ms);
	if (minutes === null) return null;
	return {
		kind: "no-limit",
		nodeId: node.id,
		title: `${nameOf(node)} has no time limit`,
		text: `It usually takes ${formatSpan(usual)}. One took ${formatSpan(longest)}.`,
		action: `Set ${formatSpan(minutes * 60_000)}`,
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
