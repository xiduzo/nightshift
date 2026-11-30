import {
	type Actor,
	type RunActionRequest,
	type RunCommandInput,
	requestOf,
} from "../../../contract";
import type { markRunUseful } from "./mark-run-useful";
import type { recordTakeOver } from "./record-take-over";
import type { releaseLease } from "./release-lease";
import type { rerunFromNode } from "./rerun-from-node";
import type { restartStep } from "./restart-step";
import type { resumeRun } from "./resume-run";
import type { sendSignal } from "./send-signal";
import type { stopRun } from "./stop-run";

type OnRun<K extends RunActionRequest["kind"]> = {
	runId: string;
	spaceId?: string;
} & Omit<Extract<RunActionRequest, { kind: K }>, "kind">;

export type ActOnRunPorts = {
	stop: ReturnType<typeof stopRun>;
	useful: ReturnType<typeof markRunUseful>;
	signal: ReturnType<typeof sendSignal>;
	releaseLease: ReturnType<typeof releaseLease>;
	resume: ReturnType<typeof resumeRun>;
	restart: ReturnType<typeof restartStep>;
	rerun: ReturnType<typeof rerunFromNode>;
	takeOver: ReturnType<typeof recordTakeOver>;
	answer(actor: Actor, request: OnRun<"answer">): Promise<void>;
	move(actor: Actor, request: OnRun<"move">): Promise<void>;
};

export type ActOnRun = {
	runId: string;
	spaceId?: string;
	action: RunActionRequest | RunCommandInput;
};

export const actOnRun =
	(ports: ActOnRunPorts) =>
	async (actor: Actor, request: ActOnRun): Promise<void> => {
		const on = { runId: request.runId, spaceId: request.spaceId };
		const action = requestOf(request.action);
		switch (action.kind) {
			case "stop": {
				const { kind: _, ...fields } = action;
				return ports.stop(actor, { ...on, ...fields });
			}
			case "answer": {
				const { kind: _, ...fields } = action;
				return ports.answer(actor, { ...on, ...fields });
			}
			case "useful": {
				const { kind: _, ...fields } = action;
				return ports.useful(actor, { ...on, ...fields });
			}
			case "signal": {
				const { kind: _, ...fields } = action;
				return ports.signal(actor, { ...on, ...fields });
			}
			case "move": {
				const { kind: _, ...fields } = action;
				return ports.move(actor, { ...on, ...fields });
			}
			case "release-lease": {
				const { kind: _, ...fields } = action;
				return ports.releaseLease(actor, { ...on, ...fields });
			}
			case "resume": {
				const { kind: _, ...fields } = action;
				return ports.resume(actor, { ...on, ...fields });
			}
			case "restart": {
				const { kind: _, ...fields } = action;
				return ports.restart(actor, { ...on, ...fields });
			}
			case "rerun": {
				const { kind: _, ...fields } = action;
				return ports.rerun(actor, { ...on, ...fields });
			}
			case "take-over":
				return ports.takeOver(actor, on);
		}
	};
