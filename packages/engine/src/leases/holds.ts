import { HostUnreachableError } from "../contract";
import type { RunHolds } from "../graph";
import { holdCovers, type LeaseHold, type RunLog } from "../log";
import { RunRefusal } from "../run-status";
import type { LeaseKeeper } from "./keeper";

export function leaseHolds(deps: {
	keeper: Pick<LeaseKeeper, "take" | "release">;
	log: Pick<RunLog, "append">;
}): RunHolds {
	const { keeper } = deps;
	return {
		async ended(runId, status) {
			if (status === "interrupted") return;
			await keeper.release(runId);
		},
		notContinuing: (runId) => keeper.release(runId),
		async resuming(row, run, at) {
			const leases = run.endedHolding.filter(
				(hold): hold is LeaseHold => hold.kind === "lease",
			);
			if (leases.length === 0) return;
			const parentOf = (stepId: string) => {
				const step = run.steps.get(stepId);
				return step ? { nodeId: step.nodeId, scope: step.scope } : null;
			};
			const again = leases.filter((hold) => holdCovers(hold, at, parentOf));
			const left = leases.filter((hold) => !again.includes(hold));
			if (left.length > 0) {
				await keeper.release(
					row.id,
					left.map((hold) => hold.name),
				);
			}
			const taken: LeaseHold[] = [];
			for (const hold of again) {
				const answer = await keeper.take(row, {
					name: hold.name,
					ttlMinutes: hold.ttlMinutes,
				});
				if (answer.kind === "held") {
					taken.push(hold);
					continue;
				}
				if (taken.length > 0) {
					await keeper.release(
						row.id,
						taken.map((took) => took.name),
					);
				}
				if (answer.kind === "unreachable") throw new HostUnreachableError();
				throw new RunRefusal(
					"not-now",
					`The run "${answer.holder.runTitle}" holds the lease "${hold.name}" now. Resume this run when that run lets go of it.`,
				);
			}
			for (const hold of taken) {
				await deps.log.append({
					type: "LeaseTaken",
					runId: row.id,
					payload: {
						name: hold.name,
						nodeId: hold.nodeId,
						ttlMinutes: hold.ttlMinutes,
						scope: hold.scope,
						...(hold.section ? { section: hold.section } : {}),
						again: true,
					},
				});
			}
		},
	};
}
