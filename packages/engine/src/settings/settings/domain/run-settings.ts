import type { ResolvedPolicy } from "@nightshift/flows";
import { DEFS, type Settings } from "./setting-defs";

export type RunSettings = Pick<
	Settings,
	| "scheduler"
	| "maxConcurrentRuns"
	| "maxStepsPerRun"
	| "budgetUsd"
	| "maxTurns"
	| "resumeInterruptedRuns"
	| "cleanUpRuns"
	| "cleanUpAfterDays"
	| "runsToKeepPerFlow"
	| "gridCountry"
	| "energyFigures"
	| "modelSizes"
	| "cpuWatts"
	| "host"
> & {
	policy: Omit<
		ResolvedPolicy,
		"maxSteps" | "resumeInterruptedRuns" | "budgetUsd" | "maxTurns"
	>;
};

export function runSettingsOf(s: Settings): RunSettings {
	return {
		scheduler: s.scheduler,
		maxConcurrentRuns: s.maxConcurrentRuns,
		maxStepsPerRun: s.maxStepsPerRun,
		budgetUsd: s.budgetUsd,
		maxTurns: s.maxTurns,
		resumeInterruptedRuns: s.resumeInterruptedRuns,
		cleanUpRuns: s.cleanUpRuns,
		cleanUpAfterDays: s.cleanUpAfterDays,
		runsToKeepPerFlow: s.runsToKeepPerFlow,
		gridCountry: s.gridCountry,
		energyFigures: s.energyFigures,
		modelSizes: s.modelSizes,
		cpuWatts: s.cpuWatts,
		host: s.host,
		policy: {
			usageLimitFirstWaitMinutes: s.usageLimitFirstWaitMinutes,
			usageLimitMaxWaitMinutes: s.usageLimitMaxWaitMinutes,
			networkGraceMinutes: s.networkGraceMinutes,
			idleMinutes: s.idleMinutes,
		},
	};
}

export function defaultRunSettings(): RunSettings {
	return {
		scheduler: DEFS.scheduler.default,
		maxConcurrentRuns: DEFS.maxConcurrentRuns.default,
		maxStepsPerRun: DEFS.maxStepsPerRun.default,
		budgetUsd: DEFS.budgetUsd.default,
		maxTurns: DEFS.maxTurns.default,
		resumeInterruptedRuns: DEFS.resumeInterruptedRuns.default,
		cleanUpRuns: DEFS.cleanUpRuns.default,
		cleanUpAfterDays: DEFS.cleanUpAfterDays.default,
		runsToKeepPerFlow: DEFS.runsToKeepPerFlow.default,
		gridCountry: DEFS.gridCountry.default,
		energyFigures: DEFS.energyFigures.default,
		modelSizes: DEFS.modelSizes.default,
		cpuWatts: DEFS.cpuWatts.default,
		host: DEFS.host.default,
		policy: {
			usageLimitFirstWaitMinutes: DEFS.usageLimitFirstWaitMinutes.default,
			usageLimitMaxWaitMinutes: DEFS.usageLimitMaxWaitMinutes.default,
			networkGraceMinutes: DEFS.networkGraceMinutes.default,
			idleMinutes: DEFS.idleMinutes.default,
		},
	};
}
