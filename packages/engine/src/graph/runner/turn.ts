import type { JsonValue } from "@nightshift/flows";
import type {
	GateVia,
	ResumedBy,
	RunRow,
	RunState,
	StoppedBy,
} from "../../log";
import { RunRefusal, type RunStatus } from "../../run-status";
import type { RunHolds } from "./holds";
import type { openThread, ThreadDeps } from "./thread";
import type { Wake } from "./wake";

export type RunnerDeps = ThreadDeps & {
	signal?: AbortSignal;
	overdueSweepMs?: number;
	openThread?: typeof openThread;
	holds?: RunHolds;
};

export type StartPlan = {
	row: RunRow;
	inputs: Record<string, JsonValue>;
	stopAt: number | null;
	dueAt?: string;
};

export type Intent =
	| { kind: "start"; prepare(): Promise<StartPlan> }
	| {
			kind: "answer";
			stepId: string;
			choice: string;
			note: string;
			byDeadline?: true;
			data?: JsonValue;
			via?: GateVia;
			queued?: true;
	  }
	| ({ kind: "wake" } & Wake)
	| { kind: "resume"; by: ResumedBy; prompt?: string }
	| { kind: "restart"; by: ResumedBy; prompt?: string }
	| {
			kind: "rerun";
			by: ResumedBy;
			nodeId: string;
			stepId?: string;
			prompt?: string;
			fresh?: boolean;
	  }
	| { kind: "stop"; by: StoppedBy }
	| { kind: "overdue"; graceMs: number }
	| { kind: "prune" }
	| { kind: "go-on" };

export type Taken =
	| { kind: "driving" }
	| { kind: "halted" }
	| { kind: "queued" }
	| { kind: "unchanged" };

export type TakeOptions = {
	whenFull?: "refuse" | "queue";
	retry?(): void;
	check?(runState: RunState): void;
};

export type Held = {
	row: RunRow;
	runState: RunState;
	active: boolean;
};

export class RestartTooLate extends RunRefusal {
	constructor(readonly status: RunStatus) {
		super(
			"step-ended",
			`The step ended before it could restart. The run is ${status} now.`,
		);
		this.name = "RestartTooLate";
	}
}

export const RELEASED = "Night Shift is restarting. Try again in a moment.";
export const ENGINE_FAILED =
	"Something went wrong in Night Shift. It saved the details. Resume the run to try again.";
