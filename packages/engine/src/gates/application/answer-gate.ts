import type { Access } from "../../access";
import {
	type Actor,
	commandOf,
	permissionOf,
	type RunActionRequest,
} from "../../contract";
import type { askAnswerProblem } from "../../graph";
import type { Walk } from "../../runs";
import {
	ANSWER_ON_ITS_WAY,
	closedWhy,
	GATE_GONE,
	GateClosedError,
	type GatedRun,
	refuseAnswer,
} from "../domain/answer";
import { lockScreenRefusal, NeedsApp } from "../domain/lock-screen";
import type { AnswerFiles, GateLists } from "./ports";

export type AnswerGatePorts = {
	openRun: Access["openRun"];
	facts: Pick<Walk["facts"], "state">;
	turns: Pick<Walk["turns"], "take">;
	walkers: Pick<Walk["walkers"], "send" | "pending">;
	gates: Pick<GateLists, "open">;
	files: AnswerFiles;
	askProblem: typeof askAnswerProblem;
};

type AskForm = Parameters<typeof askAnswerProblem>[0];

export type AnswerGate = { runId: string; spaceId?: string } & Omit<
	Extract<RunActionRequest, { kind: "answer" }>,
	"kind"
>;

export const answerGate =
	(ports: AnswerGatePorts) =>
	async (actor: Actor, request: AnswerGate): Promise<void> => {
		const { facts, turns, walkers } = ports;
		const { runId: _, spaceId, ...fields } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("answer"),
		});
		const runId = run.id;
		if (fields.via === "lock_screen") {
			const open = await ports.gates.open(run.spaceId);
			const refusal = lockScreenRefusal(open, { runId, ...fields });
			if (refusal === "needs-app") throw new NeedsApp();
			if (refusal === "gate-closed") {
				const why = closedWhy(await facts.state(runId), fields.stepId);
				throw new GateClosedError(why ?? GATE_GONE);
			}
		}
		const refuse = (state: GatedRun<AskForm>) =>
			refuseAnswer(state, fields, ports.askProblem);
		if (!walkedHere) {
			refuse(await facts.state(runId));
			if ((await walkers.pending(runId)).includes("gate.resolve")) {
				throw new GateClosedError(ANSWER_ON_ITS_WAY);
			}
			const command = commandOf({ kind: "answer", ...fields });
			if (command) await walkers.send(run, actor, command);
			return;
		}
		if (fields.files && fields.files.length > 0) {
			refuse(await facts.state(runId));
			await ports.files.save({
				runId,
				stepId: fields.stepId,
				files: fields.files,
			});
		}
		await turns.take(
			runId,
			{
				kind: "answer",
				stepId: fields.stepId,
				choice: fields.choice,
				note: fields.note ?? "",
				...(fields.data !== undefined ? { data: fields.data } : {}),
				...(fields.via ? { via: fields.via } : {}),
			},
			{ check: (runState) => refuse(runState) },
		);
	};
