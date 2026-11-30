import { nextEdge } from "@nightshift/flows";

import type { RunDetail } from "../../runs";
import type { GateChoice } from "../inbox";

export type ChoiceRoute =
	| { kind: "node"; nodeId: string; label: string }
	| { kind: "end" }
	| { kind: "limit" };

type FlowOfRun = Pick<RunDetail, "flow" | "traversals" | "steps">;

export function choiceRoutes(
	run: FlowOfRun | undefined,
	gate: { stepId: string; nodeId: string },
	choices: readonly Pick<GateChoice, "name" | "needsNote">[],
	labels: ReadonlyMap<string, string>,
): Map<string, ChoiceRoute> {
	const routes = new Map<string, ChoiceRoute>();
	if (!run) return routes;
	const step = run.steps.find((one) => one.id === gate.stepId);
	if (step?.scope) return routes;
	const node = run.flow.nodes.find((one) => one.id === gate.nodeId);
	if (!node) return routes;
	const asks = node.type === "agent";
	for (const choice of choices) {
		if (asks && choice.needsNote) continue;
		const next = nextEdge({
			flow: run.flow,
			from: gate.nodeId,
			outcome: asks ? "fail" : choice.name,
			traversals: run.traversals,
		});
		const label = (id: string) => labels.get(id) ?? id;
		routes.set(
			choice.name,
			next.kind === "edge"
				? { kind: "node", nodeId: next.edge.to, label: label(next.edge.to) }
				: next.kind === "fan-out"
					? {
							kind: "node",
							nodeId: next.edges[0]?.to ?? "",
							label: next.edges.map((edge) => label(edge.to)).join(" and "),
						}
					: next.kind === "end"
						? { kind: "end" }
						: { kind: "limit" },
		);
	}
	return routes;
}

export function routeText(route: ChoiceRoute | undefined): string | null {
	switch (route?.kind) {
		case "node":
			return `Goes to ${route.label}`;
		case "end":
			return "Ends the run";
		case "limit":
			return "Stops the run";
		default:
			return null;
	}
}

export function routeNote(route: ChoiceRoute | undefined): string | null {
	return route?.kind === "limit" ? "This path reached its limit." : null;
}

export function isDestructive(choice: Pick<GateChoice, "color">): boolean {
	return choice.color === "red";
}

export function needsConfirm(
	choice: Pick<GateChoice, "color">,
	route: ChoiceRoute | undefined,
): boolean {
	return (
		isDestructive(choice) || route?.kind === "end" || route?.kind === "limit"
	);
}

export function confirmText(
	route: ChoiceRoute | undefined,
	choiceName: string,
	runTitle: string,
): { title: string; body: string } {
	switch (route?.kind) {
		case "end":
			return {
				title: "End the run?",
				body: `This answer ends the run ${runTitle}.`,
			};
		case "limit":
			return {
				title: "Stop the run?",
				body: `This path reached its limit. This answer stops the run ${runTitle}. You can resume it later.`,
			};
		case "node":
			return {
				title: `Sign off on ${choiceName}?`,
				body: `${routeText(route)} in the run ${runTitle}.`,
			};
		default:
			return {
				title: `Sign off on ${choiceName}?`,
				body: `The run ${runTitle} gets this answer.`,
			};
	}
}

export function sentText(
	route: ChoiceRoute | undefined,
	runTitle: string,
	walkerElsewhere: string | null,
): string {
	if (route?.kind === "end") return "The run ends.";
	if (route?.kind === "limit") return "The run stops.";
	const goesOn =
		route?.kind === "node"
			? `${runTitle} continues at ${route.label}`
			: `${runTitle} continues`;
	if (walkerElsewhere) return `${goesOn} when ${walkerElsewhere} is online.`;
	return /[.?!]$/.test(goesOn) ? goesOn : `${goesOn}.`;
}
