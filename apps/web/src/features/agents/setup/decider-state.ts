import type { DeciderSetupJob, DeciderSetupStatus } from "@/shared/api";

export type DeciderChoice = "local" | "typesafe";

export type DeciderNote =
	| { tone: "done"; text: string }
	| { tone: "problem"; text: string; output: string | null };

export type DeciderStep =
	| { kind: "choose"; note: DeciderNote | null }
	| { kind: "installing"; since: number }
	| { kind: "starting" }
	| { kind: "downloading"; percent: number };

const DECIDER_WORDS: Record<string, string> = {
	ollama: "Ollama on this computer",
	typesafe: "TypeSafe Jev",
};

export function readyText(decider: string): string {
	return `New Decision nodes use ${DECIDER_WORDS[decider] ?? decider}.`;
}

export function deciderStep(job: DeciderSetupJob): DeciderStep {
	switch (job.state) {
		case "idle":
		case "cancelled":
			return { kind: "choose", note: null };
		case "ready":
			return {
				kind: "choose",
				note: { tone: "done", text: readyText(job.decider) },
			};
		case "install-failed":
			return {
				kind: "choose",
				note: {
					tone: "problem",
					text: job.problem,
					output: job.output.trim() ? job.output : null,
				},
			};
		case "failed":
			return {
				kind: "choose",
				note: { tone: "problem", text: job.problem, output: null },
			};
		case "installing":
			return { kind: "installing", since: job.since };
		case "starting":
			return { kind: "starting" };
		case "downloading":
			return { kind: "downloading", percent: job.percent };
	}
}

export function deciderRuns(job: DeciderSetupJob): boolean {
	return (
		job.state === "installing" ||
		job.state === "starting" ||
		job.state === "downloading"
	);
}

export function justChosen(
	before: DeciderSetupJob | undefined,
	after: DeciderSetupJob,
): Extract<DeciderSetupJob, { state: "ready" }> | null {
	if (after.state !== "ready" || !before || !deciderRuns(before)) return null;
	return after;
}

export function offerDecider(status: DeciderSetupStatus | undefined): boolean {
	return status?.available === true && !status.current.chosen;
}

export function choiceOf(status: DeciderSetupStatus): DeciderChoice {
	return status.current.decider === "typesafe" ? "typesafe" : "local";
}

export function aboutSize(bytes: number): string {
	if (bytes >= 1e9) return `about ${Math.round(bytes / 1e9)} GB`;
	return `about ${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

export function localSummary(status: DeciderSetupStatus): string {
	const { local } = status;
	if (local.answers && local.hasModel) {
		return "Private. No account. The model is on this computer.";
	}
	return `Private. No account. Downloads a model of ${aboutSize(local.bytes)}.`;
}

export type LocalAction =
	| { kind: "use" }
	| { kind: "install"; command: string }
	| { kind: "download"; url: string };

export function localAction(status: DeciderSetupStatus): LocalAction {
	const { install } = status.local;
	if (!install) return { kind: "use" };
	return install.kind === "brew"
		? { kind: "install", command: install.command }
		: { kind: "download", url: install.url };
}

export function downloadLine(percent: number, bytes: number): string {
	return `${Math.round(percent)}% of ${aboutSize(bytes)}`;
}
