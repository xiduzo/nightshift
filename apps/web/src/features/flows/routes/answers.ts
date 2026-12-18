import { type FlowRoutes, formatWh } from "@nightshift/client";
import type { Flow, FlowNode } from "@nightshift/flows";
import { formatCost, formatSpan } from "@/shared/format";
import { average, nameOf } from "./route-facts";

export const USUAL_RUNS = 5;
const MOSTLY = 0.8;
const FAILING = 0.5;
const RARELY = 0.1;
const FAILED_SPEND = 1 / 3;

export type EndCounts = {
	planned: number;
	failed: number;
	stopped: number;
	total: number;
};

export type WorseChange = { at: number; runs: number; finished: number };

export function isGate(node: FlowNode): boolean {
	return node.type === "decision" && node.by === "person";
}

export function endCounts(flow: Flow, routes: FlowRoutes): EndCounts {
	const counts = { planned: 0, failed: 0, stopped: 0, total: 0 };
	for (const end of routes.ends) {
		const node = flow.nodes.find((candidate) => candidate.id === end.nodeId);
		counts.total += end.count;
		if (
			end.status === "failed" ||
			(node?.type === "end" && node.status === "failed")
		)
			counts.failed += end.count;
		else if (end.status === "stopped") counts.stopped += end.count;
		else counts.planned += end.count;
	}
	return counts;
}

function runs(count: number): string {
	return count === 1 ? "1 run" : `${count} runs`;
}

function moreRuns(total: number): string {
	const more = USUAL_RUNS - total;
	return `Run it ${more === 1 ? "1 more time" : `${more} more times`} to see what is usual.`;
}

export function workAnswer(
	flow: Flow,
	routes: FlowRoutes,
	worse: WorseChange | null,
	day: (at: number) => string,
): string {
	const { planned, failed, total } = endCounts(flow, routes);
	if (worse) {
		const notFinished = worse.runs - worse.finished;
		return `Worse since your change of ${day(worse.at)}: ${notFinished} of the last ${runs(worse.runs)} did not finish.`;
	}
	if (total < USUAL_RUNS) {
		const all =
			total === 2 ? "Both runs" : total === 1 ? "The run" : "All runs";
		return planned === total
			? `${all} ended as planned. ${moreRuns(total)}`
			: `${failed} of ${runs(total)} failed. ${moreRuns(total)}`;
	}
	if (planned / total >= MOSTLY)
		return `Yes. ${planned} of ${total} runs end as planned.`;
	if (failed / total >= FAILING) {
		const [top] = routes.stops;
		const node = top && flow.nodes.find((one) => one.id === top.nodeId);
		const where =
			top && node && top.count * 2 >= failed
				? `, ${top.count} of them in ${nameOf(node)}`
				: "";
		return `Not yet. ${failed} of ${total} runs fail${where}.`;
	}
	return `Mostly. ${planned} of ${total} runs end as planned, ${failed} fail.`;
}

export function costAnswer(routes: FlowRoutes): string {
	if (routes.runs === 0) return "";
	const perRun = formatCost(routes.costUsd / routes.runs);
	const energy =
		routes.energyWh === null ? "" : ` and ≈ ${formatWh(routes.energyWh)}`;
	const parts = [`${perRun}${energy} a run.`];
	if (routes.cleaner)
		parts.push(
			`${routes.cleaner.in} of ${runs(routes.cleaner.of)} started in a cleaner hour.`,
		);
	if (routes.failedUsd > 0 && routes.failedUsd / routes.costUsd >= FAILED_SPEND)
		parts.push(
			`${formatCost(routes.failedUsd)} of ${formatCost(routes.costUsd)} went to runs that failed.`,
		);
	return parts.join(" ");
}

export function youAnswer(flow: Flow, routes: FlowRoutes): string {
	const gates = flow.nodes.filter(isGate);
	if (gates.length === 0)
		return "Never. This flow has no Gate, so it does not wait for you.";
	const facts = gates.flatMap((gate) => {
		const known = routes.stations[gate.id];
		return known ? [known] : [];
	});
	const reached = Math.max(0, ...facts.map((known) => known.runs));
	if (reached === 0)
		return gates.length === 1
			? "Not yet. No run reached its Gate."
			: "Not yet. No run reached a Gate.";
	const wait = average(facts.flatMap((known) => known.ms));
	const waits = wait === null ? "" : ` ${formatSpan(wait)}`;
	if (reached / routes.runs < RARELY)
		return `Rarely. ${reached} of ${routes.runs} runs ask you.${
			wait === null ? "" : ` You answer in${waits}.`
		}`;
	const where = gates.length === 1 ? "At one Gate" : `At ${gates.length} Gates`;
	const reach = gates.length === 1 ? "reaches it" : "reaches one";
	return `${where}, in ${reached} of ${routes.runs} runs.${
		wait === null ? "" : ` A run that ${reach} waits${waits} for you.`
	}`;
}
