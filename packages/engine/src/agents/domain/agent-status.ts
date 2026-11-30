import type { HarnessName } from "@nightshift/flows";
import type { Actor } from "../../contract";
import type { AgentSetupJob } from "./setup-jobs";
import type { AgentSetupBlock } from "./setup-place";
import type { SetupFacts } from "./setup-runs";

export const MAX_CODE = 2_048;

export type AgentSetupView = {
	harness: HarnessName;
	label: string;
	vendor: string;
	path: string | null;
	install: { command: string; source: string };
	signIn: { command: string };
	job: AgentSetupJob;
};

export type AgentSetupStatus = {
	available: boolean;
	reason: AgentSetupBlock | null;
	message: string | null;
	agents: AgentSetupView[];
};

export type AgentSetupCaller = { actor: Actor; here: boolean };

export function agentViewOf(input: {
	harness: HarnessName;
	label: string;
	setup: SetupFacts;
	path: string | null;
	signInCommand: string;
	job: AgentSetupJob;
	installCommand: string;
}): AgentSetupView {
	return {
		harness: input.harness,
		label: input.label,
		vendor: input.setup.vendor,
		path: input.path,
		install: {
			command: input.installCommand,
			source: input.setup.installScript,
		},
		signIn: { command: input.signInCommand },
		job: input.job,
	};
}

export function agentIn(
	status: AgentSetupStatus,
	harness: AgentSetupView["harness"],
): AgentSetupView {
	const agent = status.agents.find((row) => row.harness === harness);
	if (!agent) throw new Error(`No setup for ${harness}.`);
	return agent;
}
