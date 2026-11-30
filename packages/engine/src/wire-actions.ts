import type { Access } from "./access";
import { type Move, type Walk, wireActions } from "./runs";
import type { UsageNotes } from "./usage";

export function wireEngineActions(deps: {
	access: Pick<Access, "openRun">;
	walk: Pick<Walk, "facts" | "turns" | "walkers" | "holds">;
	answer: Parameters<typeof wireActions>[0]["answer"];
	move: Move["moveRun"];
	leases: Parameters<typeof wireActions>[0]["leases"];
	usage?: UsageNotes;
}) {
	const acts = wireActions({
		access: deps.access,
		walk: deps.walk,
		leases: deps.leases,
		...(deps.usage ? { usage: deps.usage } : {}),
		answer: deps.answer,
		move: deps.move,
	});

	return {
		actions: { act: acts.actOnRun },
		runs: {
			act: acts.actOnRun,
			stop: acts.stopRun,
			resume: acts.resumeRun,
			restartStep: acts.restartStep,
			rerun: acts.rerunFromNode,
			signal: acts.sendSignal,
			releaseLease: acts.releaseLease,
			markUseful: acts.markRunUseful,
			takeOver: acts.recordTakeOver,
		},
	};
}
