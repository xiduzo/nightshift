import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import {
	type Actor,
	type HeldStartView,
	personOf,
	type StartRunInput,
} from "../../../contract";
import type { RunSummary } from "../../../read";
import { heldStartView, waitProblem, waitUntil } from "../domain/held-start";
import { holdOrStart } from "../domain/start-steps";
import type { HeldStartLog, HoldPlace, RunStarts, StartHours } from "./ports";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type HoldStartPorts = {
	openSpace: Access["openSpace"];
	log: Pick<HeldStartLog, "held">;
	hours: Pick<StartHours, "pick">;
	runs: RunStarts;
	place: Pick<HoldPlace, "walkerId">;
	now(): number;
	newId(): string;
};

export type HoldStart = {
	spaceId: string;
	input: StartRunInput;
	waitMinutes: number;
};

export type HoldStartResult =
	| { kind: "run"; run: RunSummary }
	| { kind: "held"; held: HeldStartView };

export const holdStart =
	(ports: HoldStartPorts) =>
	async (actor: Actor, request: HoldStart): Promise<HoldStartResult> => {
		const { spaceId, waitMinutes } = request;
		await ports.openSpace(actor, { spaceId, need: STARTS_RUNS });
		const problem = waitProblem(waitMinutes);
		if (problem !== null) throw new Refusal("invalid", problem);
		if (request.input.test) {
			throw new Refusal("invalid", "A test run starts at once.");
		}
		const person = personOf(actor);
		const input: StartRunInput =
			person === null ? request.input : { ...request.input, startedBy: person };
		const at = ports.now();
		const outcome = await holdOrStart(
			{
				spaceId,
				input,
				trigger: null,
				at,
				latest: waitUntil(at, waitMinutes, input.stopAt),
			},
			{
				pick: (from, until) => ports.hours.pick(from, until),
				start: () => ports.runs.start(actor, { ...input, spaceId }),
				walkerId: () => ports.place.walkerId(),
				newId: () => ports.newId(),
				held: (held) => ports.log.held(held),
			},
		);
		return outcome.kind === "run"
			? outcome
			: { kind: "held", held: heldStartView(outcome.held) };
	};
