import type { Access } from "../../access";
import { rerunNodeRefusal } from "../../graph";
import {
	deriveSteps,
	lastHarnessSession,
	parseRunFlow,
	takesPrompt,
} from "../../read";
import type { UsageNotes } from "../../usage";
import type { Walk } from "../walk";
import {
	type KeeperRunLeasesDeps,
	keeperRunLeases,
} from "./adapters/out/keeper-run-leases";
import { type ActOnRunPorts, actOnRun } from "./application/act-on-run";
import { markRunUseful } from "./application/mark-run-useful";
import { recordTakeOver } from "./application/record-take-over";
import { releaseLease } from "./application/release-lease";
import { rerunFromNode } from "./application/rerun-from-node";
import { restartStep } from "./application/restart-step";
import { resumeRun } from "./application/resume-run";
import { sendSignal } from "./application/send-signal";
import { stopRun } from "./application/stop-run";

export type ActionsDeps = {
	access: Pick<Access, "openRun">;
	walk: Pick<Walk, "facts" | "turns" | "walkers" | "holds">;
	leases: KeeperRunLeasesDeps;
	usage?: UsageNotes;
	answer: ActOnRunPorts["answer"];
	move: ActOnRunPorts["move"];
};

export type Actions = {
	actOnRun: ReturnType<typeof actOnRun>;
	stopRun: ReturnType<typeof stopRun>;
	resumeRun: ReturnType<typeof resumeRun>;
	restartStep: ReturnType<typeof restartStep>;
	rerunFromNode: ReturnType<typeof rerunFromNode>;
	sendSignal: ReturnType<typeof sendSignal>;
	releaseLease: ReturnType<typeof releaseLease>;
	markRunUseful: ReturnType<typeof markRunUseful>;
	recordTakeOver: ReturnType<typeof recordTakeOver>;
};

export function wireActions(deps: ActionsDeps): Actions {
	const { openRun } = deps.access;
	const { facts, turns, walkers, holds } = deps.walk;
	const shared = { openRun, facts, turns, walkers };
	const cases = {
		stopRun: stopRun(shared),
		resumeRun: resumeRun({ ...shared, holds, takesPrompt }),
		restartStep: restartStep({ ...shared, holds, deriveSteps }),
		rerunFromNode: rerunFromNode({
			...shared,
			holds,
			flowOf: parseRunFlow,
			rerunNodeRefusal,
		}),
		sendSignal: sendSignal(shared),
		releaseLease: releaseLease({
			...shared,
			leases: keeperRunLeases(deps.leases),
		}),
		markRunUseful: markRunUseful({
			...shared,
			...(deps.usage ? { usage: deps.usage } : {}),
		}),
		recordTakeOver: recordTakeOver({ ...shared, lastHarnessSession }),
	};
	return {
		...cases,
		actOnRun: actOnRun({
			stop: cases.stopRun,
			useful: cases.markRunUseful,
			signal: cases.sendSignal,
			releaseLease: cases.releaseLease,
			resume: cases.resumeRun,
			restart: cases.restartStep,
			rerun: cases.rerunFromNode,
			takeOver: cases.recordTakeOver,
			answer: deps.answer,
			move: deps.move,
		}),
	};
}
