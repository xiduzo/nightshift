import type {
	AgentSetupJob,
	AgentSetupView,
	CliCheck,
	HarnessRowName,
} from "@/shared/api";

export type SetupNote =
	| { tone: "done"; text: string }
	| { tone: "problem"; text: string; output: string | null };

export const ANSWERS_FOR = "It answers for the Builder and the Improver.";

export type SetupStep =
	| { kind: "choose"; action: "install" | "sign-in"; note: SetupNote | null }
	| { kind: "installing"; since: number }
	| { kind: "checking" }
	| { kind: "browser"; url: string | null; codeNeeded: boolean };

export function setupStep(agent: AgentSetupView): SetupStep {
	const { job } = agent;
	const action = agent.path ? "sign-in" : "install";
	switch (job.state) {
		case "idle":
		case "cancelled":
			return { kind: "choose", action, note: null };
		case "installed":
			return {
				kind: "choose",
				action: "sign-in",
				note: {
					tone: "done",
					text: `${agent.label} is installed. Sign in to use it.`,
				},
			};
		case "ready":
			return {
				kind: "choose",
				action: "sign-in",
				note: {
					tone: "done",
					text: `${agent.label} is ready. ${ANSWERS_FOR}`,
				},
			};
		case "install-failed":
			return {
				kind: "choose",
				action,
				note: {
					tone: "problem",
					text: job.problem,
					output: job.output.trim() ? job.output : null,
				},
			};
		case "sign-in-failed":
			return {
				kind: "choose",
				action,
				note: { tone: "problem", text: job.problem, output: null },
			};
		case "installing":
			return { kind: "installing", since: job.since };
		case "checking":
			return { kind: "checking" };
		case "signing-in":
		case "code-needed":
			return {
				kind: "browser",
				url: job.url,
				codeNeeded: job.state === "code-needed",
			};
	}
}

export function setupRuns(job: AgentSetupJob): boolean {
	switch (job.state) {
		case "installing":
		case "checking":
		case "signing-in":
		case "code-needed":
			return true;
		default:
			return false;
	}
}

export function justReady(
	before: AgentSetupJob | undefined,
	after: AgentSetupJob,
): Extract<AgentSetupJob, { state: "ready" }> | null {
	if (after.state !== "ready" || !before || !setupRuns(before)) return null;
	return after;
}

export const RECOMMENDED: HarnessRowName = "claude-code";

export function pickAgent(
	agents: readonly AgentSetupView[],
	wanted?: HarnessRowName,
): AgentSetupView | undefined {
	return (
		agents.find((agent) => agent.harness === wanted) ??
		agents.find((agent) => setupRuns(agent.job)) ??
		agents.find((agent) => agent.harness === RECOMMENDED) ??
		agents[0]
	);
}

const ACCOUNT: Partial<Record<HarnessRowName, string>> = {
	"claude-code": "Claude",
	codex: "ChatGPT",
};

export function signInAccount(
	agent: Pick<AgentSetupView, "harness" | "label">,
) {
	return ACCOUNT[agent.harness] ?? agent.label;
}

export function actionLabel(
	agent: Pick<AgentSetupView, "harness" | "label">,
	action: "install" | "sign-in",
	signedIn: boolean,
): string {
	if (action === "install") return `Install ${agent.label}`;
	return signedIn ? `Add ${agent.label}` : `Sign in to ${signInAccount(agent)}`;
}

export function agentSummary(
	agent: Pick<AgentSetupView, "vendor" | "path">,
): string {
	return `${agent.vendor} · ${agent.path ? "Installed" : "Not installed"}`;
}

const TYPICAL_INSTALL_MS = 60_000;

export function installProgress(since: number, now: number): number {
	const elapsed = Math.max(0, now - since);
	return Math.round(90 * (1 - Math.exp((-2 * elapsed) / TYPICAL_INSTALL_MS)));
}

export function setupOffer(
	agent: AgentSetupView | undefined,
	check: Pick<CliCheck, "path" | "signIn"> | undefined,
): "install" | "sign-in" | "running" | null {
	if (!agent) return null;
	if (setupRuns(agent.job)) return "running";
	if (!check) return null;
	if (!check.path) return "install";
	return check.signIn === "signed_out" ? "sign-in" : null;
}
