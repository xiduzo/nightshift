import type { OutcomeColor } from "@nightshift/flows";
import type { NodeRunState } from "../nodes";
import type { StepState } from "../outcomes";

export type SectionRunSummary = {
	now: { nodeId: string; state: StepState } | null;
	latest: { nodeId: string; state: StepState; color?: OutcomeColor } | null;
	running: string[];
	waiting: string[];
	failed: string[];
	reached: number;
};

const ACTIVE = new Set<StepState>(["running", "waiting", "sleeping"]);
const FAILED = new Set<StepState>(["fail", "error"]);

export function sectionRunSummary(
	members: readonly string[],
	states: ReadonlyMap<string, NodeRunState>,
	order: readonly string[],
): SectionRunSummary {
	const inside = new Set(members);
	const summary: SectionRunSummary = {
		now: null,
		latest: null,
		running: [],
		waiting: [],
		failed: [],
		reached: 0,
	};
	for (const id of members) {
		const run = states.get(id);
		if (!run) continue;
		summary.reached += 1;
		if (run.state === "waiting") summary.waiting.push(id);
		else if (ACTIVE.has(run.state)) summary.running.push(id);
		else if (FAILED.has(run.state)) summary.failed.push(id);
	}
	for (let at = order.length - 1; at >= 0; at--) {
		const id = order[at] as string;
		const state = states.get(id)?.state;
		if (!inside.has(id) || !state) continue;
		summary.latest ??= { nodeId: id, state };
		if (ACTIVE.has(state)) {
			summary.now = { nodeId: id, state };
			break;
		}
	}
	if (summary.now) summary.latest = summary.now;
	return summary;
}
