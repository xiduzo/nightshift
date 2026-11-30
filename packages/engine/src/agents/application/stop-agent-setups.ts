import { now } from "@nightshift/time";

import type { AgentJobs } from "../domain/setup-jobs";

export type StopAgentSetupsPorts = { jobs: AgentJobs };

export const stopAgentSetups =
	(ports: StopAgentSetupsPorts) =>
	(_request?: Record<string, never>): void => {
		ports.jobs.stopAll(now());
	};
