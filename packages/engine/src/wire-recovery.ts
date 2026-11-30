import { parseCalledFlows, parseRunFlow } from "./read";
import { wireRecovery } from "./runs";

type RecoveryDeps = Parameters<typeof wireRecovery>[0];

export function wireEngineRecovery(
	deps: Omit<
		RecoveryDeps,
		"openWork" | "waits" | "facts" | "turns" | "holds" | "openRun"
	> &
		Omit<RecoveryDeps["openWork"], "flowOf" | "calledFlowsOf"> & {
			walk: Pick<RecoveryDeps, "facts" | "turns" | "holds">;
			access: Pick<RecoveryDeps, "openRun">;
		},
) {
	const { db, log, walk } = deps;
	const recovery = wireRecovery({
		...deps,
		facts: walk.facts,
		turns: walk.turns,
		holds: walk.holds,
		openRun: deps.access.openRun,
		openWork: {
			db,
			log,
			bus: deps.bus,
			flowOf: parseRunFlow,
			calledFlowsOf: parseCalledFlows,
			runHolds: deps.runHolds,
		},
		waits: { db, log },
	});

	return {
		recoverInterruptedWork: () => recovery.recoverRuns(),
		armResumes: () => recovery.armResumes(),
		signals: { send: recovery.signalProjectRuns },
		wakeLeaseSleeps(): void {
			void recovery.wakeSleepingRuns("lease").catch(() => {});
		},
		wakeOfflineSleeps: () => recovery.wakeSleepingRuns("device-offline"),
		stopForNightShift: (runId: string) => recovery.stopRunForNightShift(runId),
	};
}
