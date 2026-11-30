import type { DeciderName } from "@nightshift/flows";

import type { OllamaInstall } from "./decider-plan";
import type { DeciderSetupJob } from "./setup-jobs";
import type { AgentSetupBlock } from "./setup-place";

export type DeciderSetupStatus = {
	available: boolean;
	reason: AgentSetupBlock | null;
	message: string | null;
	current: { decider: DeciderName; chosen: boolean };
	local: {
		model: string;
		bytes: number;
		where: string | null;
		installed: boolean;
		answers: boolean;
		hasModel: boolean;
		install: OllamaInstall | null;
	};
	typesafe: {
		keySaved: boolean;
		keyPage: string;
	};
	job: DeciderSetupJob;
};
