import type { AgentSetupStatus, DeciderSetupStatus } from "@/shared/api";
import { allAnswer, type CheckSummary } from "./check-state";
import { readyText } from "./decider-state";
import { setupRuns, setupStep } from "./setup-state";

export type SetupCardAction =
	| { kind: "set-up"; running: "installing" | "signing-in" | null }
	| { kind: "choose" }
	| { kind: "check"; again: boolean }
	| { kind: "add-project" }
	| { kind: "open"; page: "agents" | "settings" };

export type SetupCardRow = {
	done: boolean;
	text: string;
	action: SetupCardAction | null;
};

const AGENT_TEXT = "An agent does the work in your flows.";
const DECIDER_TEXT = "A flow can let a model pick the next step.";
const CHECK_TEXT = "Night Shift asks each of its agents one small question.";

export function agentRow(
	profiles: readonly { name: string }[],
	setup: AgentSetupStatus | null | undefined,
): SetupCardRow {
	const [first] = profiles;
	if (first) {
		return {
			done: true,
			text:
				profiles.length === 1
					? `Agent nodes can use the profile ${first.name}.`
					: `Agent nodes can use ${profiles.length} profiles.`,
			action: null,
		};
	}
	if (setup === undefined) {
		return { done: false, text: AGENT_TEXT, action: null };
	}
	if (setup?.available && setup.agents.length > 0) {
		const busy = setup.agents.find((agent) => setupRuns(agent.job));
		const names = setup.agents.map((agent) => agent.label).join(" or ");
		return {
			done: false,
			text: `${AGENT_TEXT} Night Shift installs ${names} and helps you sign in.`,
			action: {
				kind: "set-up",
				running: !busy
					? null
					: setupStep(busy).kind === "installing"
						? "installing"
						: "signing-in",
			},
		};
	}
	return {
		done: false,
		text: `${AGENT_TEXT} ${setup?.message ?? "Add one in Settings."}`,
		action: { kind: "open", page: "agents" },
	};
}

export function deciderRow(
	status: DeciderSetupStatus | null | undefined,
): SetupCardRow {
	if (status === undefined) {
		return { done: false, text: DECIDER_TEXT, action: null };
	}
	if (status?.current.chosen) {
		return {
			done: true,
			text: readyText(status.current.decider),
			action: null,
		};
	}
	if (status?.available) {
		return { done: false, text: DECIDER_TEXT, action: { kind: "choose" } };
	}
	return {
		done: false,
		text: `${DECIDER_TEXT} ${status?.message ?? "Choose one in Settings."}`,
		action: { kind: "open", page: "settings" },
	};
}

export function checkRow(
	agentDone: boolean,
	summary: CheckSummary | null,
): SetupCardRow {
	if (!agentDone) {
		return {
			done: false,
			text: `${CHECK_TEXT} Connect an agent first.`,
			action: null,
		};
	}
	if (!summary || summary.total === 0) {
		return { done: false, text: CHECK_TEXT, action: null };
	}
	if (allAnswer(summary)) {
		return {
			done: true,
			text: "Night Shift's agents answer.",
			action: null,
		};
	}
	if (summary.failed > 0) {
		return {
			done: false,
			text:
				summary.failed === 1
					? "One check found a problem. Open the check to fix it."
					: `${summary.failed} checks found a problem. Open the check to fix them.`,
			action: { kind: "check", again: true },
		};
	}
	return {
		done: false,
		text: CHECK_TEXT,
		action: { kind: "check", again: false },
	};
}

export function projectRow(
	projects: readonly { name: string }[] | undefined,
): SetupCardRow {
	const [first] = projects ?? [];
	if (first && projects) {
		return {
			done: true,
			text:
				projects.length === 1
					? `You have the project ${first.name}.`
					: `You have ${projects.length} projects.`,
			action: null,
		};
	}
	return {
		done: false,
		text: "A project holds your flows and their runs. It needs no folder.",
		action: projects ? { kind: "add-project" } : null,
	};
}

export function requiredStepOpen(
	profiles: readonly unknown[] | undefined,
	projects: readonly unknown[] | undefined,
): boolean {
	if (!profiles || !projects) return false;
	return profiles.length === 0 || projects.length === 0;
}

export function setupCardLine(agentDone: boolean, projectDone: boolean) {
	return agentDone && projectDone
		? "You are ready. Open a project and start a run."
		: "Connect an agent and add a project. Then start your first run.";
}

const LATER_KEY = "nightshift.get-started.later";

export function laterChosen(store: Pick<Storage, "getItem"> | undefined) {
	try {
		return store?.getItem(LATER_KEY) === "1";
	} catch {
		return false;
	}
}

export function chooseLater(store: Pick<Storage, "setItem"> | undefined) {
	try {
		store?.setItem(LATER_KEY, "1");
	} catch {}
}
