export type UsageMoment =
	| { kind: "flow-created"; from: string; starter?: string }
	| {
			kind: "schedule-changed";
			enabled: boolean;
			webhook: boolean;
			scorePullRequests: boolean;
	  }
	| { kind: "schedule-fired" }
	| {
			kind: "schedule-skipped";
			reason: "missed" | "paused" | "still_open";
	  }
	| {
			kind: "gate-answered";
			by: "person" | "deadline";
			via: "web" | "phone" | "lock_screen" | "_OTHER";
			waitMs: number;
			hasDeadline: boolean;
			isForm: boolean;
	  }
	| {
			kind: "run-scored";
			runId: string;
			score: string;
			value: number;
			elapsedMs?: number;
	  }
	| {
			kind: "project-added";
			source: string;
			hasRemote: boolean;
			starters: number;
	  }
	| { kind: "project-checked"; steps: { id: string; status: string }[] }
	| {
			kind: "agent-checked";
			harness: string;
			installed: boolean;
			signIn: "signed_in" | "signed_out" | "unknown";
	  }
	| { kind: "install-started"; entry: string; host: boolean }
	| {
			kind: "install-active";
			agents: number;
			phone: boolean;
			paired: boolean;
			spaces: number;
			members: number;
	  }
	| { kind: "knowledge-document-measured"; projectId: string; bytes: number }
	| { kind: "process-crashed" };

export type UsageNotes = {
	note(moment: UsageMoment): void;
};
