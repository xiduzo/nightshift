import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { type Actor, personOf, type StartRunInput } from "../../../contract";
import type { RunSummary } from "../../../read";
import {
	type HeldStart,
	type HeldStartView,
	heldInputOf,
	heldStartView,
	MAX_WAIT_MINUTES,
	MIN_WAIT_MINUTES,
	waitUntil,
} from "../domain/held-start";
import type { HeldStartLog, HoldPlace, RunStarts, StartHours } from "./ports";

const STARTS_RUNS: Permissions = { run: ["start"] };

export type HoldStartPorts = {
	openSpace: Access["openSpace"];
	log: Pick<HeldStartLog, "held">;
	hours: StartHours;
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
		if (
			!Number.isInteger(waitMinutes) ||
			waitMinutes < MIN_WAIT_MINUTES ||
			waitMinutes > MAX_WAIT_MINUTES
		) {
			throw new Refusal(
				"invalid",
				`Wait from ${MIN_WAIT_MINUTES} minutes to ${MAX_WAIT_MINUTES / 60} hours.`,
			);
		}
		if (request.input.test) {
			throw new Refusal("invalid", "A test run starts at once.");
		}
		const person = personOf(actor);
		const input: StartRunInput =
			person === null ? request.input : { ...request.input, startedBy: person };
		const at = ports.now();
		const latest = waitUntil(at, waitMinutes, input.stopAt);
		const pick = latest > at ? await ports.hours.pick(at, latest) : null;
		if (!pick || pick.now) {
			return {
				kind: "run",
				run: await ports.runs.start(actor, { ...input, spaceId }),
			};
		}
		const held: HeldStart = {
			holdId: ports.newId(),
			spaceId,
			projectId: input.projectId,
			walkerId: await ports.place.walkerId(),
			...heldInputOf(input),
			at,
			startAt: pick.at,
			latest,
			share: pick.share,
			trigger: null,
		};
		await ports.log.held(held);
		return { kind: "held", held: heldStartView(held) };
	};
