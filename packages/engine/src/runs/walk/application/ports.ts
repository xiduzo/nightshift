import type { Actor, RunCommandInput, RunCommandKind } from "../../../contract";
import type { Held, Intent, Taken, TakeOptions } from "../../../graph";
import type {
	EngineEventType,
	EnginePayloads,
	LoggedEvent,
	RunRow,
	RunState,
} from "../../../log";

export type RunFacts = {
	state(runId: string): Promise<RunState>;
	events(runId: string): Promise<LoggedEvent[]>;
	append<T extends EngineEventType>(event: {
		type: T;
		payload: EnginePayloads[T];
		runId: string;
		stepId?: string | null;
		sessionId?: string | null;
	}): Promise<LoggedEvent>;
	changed(runId: string): void;
	walkerId(): Promise<string>;
};

export type Turns = {
	take(runId: string, intent: Intent, options?: TakeOptions): Promise<Taken>;
	hold<T>(
		runId: string,
		work: (held: Held) => Promise<T>,
		options?: { arrival?: boolean },
	): Promise<T>;
	forget(runId: string): void;
	isActive(runId: string): boolean;
	restore(runId: string, state: RunState): void;
	continueTranscriptAfter(runId: string, seq: number): void;
};

export type Walkers = {
	send(
		run: Pick<RunRow, "id" | "spaceId" | "walkerId">,
		actor: Actor,
		command: RunCommandInput,
	): Promise<void>;
	pending(runId: string): Promise<readonly RunCommandKind[]>;
};
