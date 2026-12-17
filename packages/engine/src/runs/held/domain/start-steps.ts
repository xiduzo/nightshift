import { wordsFor } from "@nightshift/refusal";
import type { ShareSource, StartRunInput } from "../../../contract";
import {
	endOf,
	type HeldStart,
	type HeldStartEnd,
	type HeldStartEnded,
	type HeldTrigger,
	heldInputOf,
	withStarter,
} from "./held-start";

export type HourPick = {
	at: number;
	share: number;
	source: ShareSource;
	now: boolean;
} | null;

export type HoldOrStart = {
	spaceId: string;
	input: StartRunInput;
	trigger: HeldTrigger | null;
	at: number;
	latest: number;
};

export async function holdOrStart<Run>(
	request: HoldOrStart,
	steps: {
		pick(from: number, until: number): Promise<HourPick>;
		start(): Promise<Run>;
		walkerId(): Promise<string>;
		newId(): string;
		held(start: HeldStart): Promise<void>;
	},
): Promise<{ kind: "run"; run: Run } | { kind: "held"; held: HeldStart }> {
	const { spaceId, input, trigger, at, latest } = request;
	const pick = latest > at ? await steps.pick(at, latest) : null;
	if (!pick || pick.now) return { kind: "run", run: await steps.start() };
	const held: HeldStart = {
		holdId: steps.newId(),
		spaceId,
		projectId: input.projectId,
		walkerId: await steps.walkerId(),
		...heldInputOf(input),
		trigger,
		at,
		startAt: pick.at,
		latest,
		share: pick.share,
	};
	await steps.held(held);
	return { kind: "held", held };
}

export async function startHeld(
	held: HeldStart,
	how: HeldStartEnd,
	steps: {
		scheduled(
			input: StartRunInput,
			trigger: HeldTrigger,
		): Promise<{ id: string }>;
		run(input: StartRunInput & { spaceId: string }): Promise<{ id: string }>;
		ended(end: HeldStartEnded & { projectId: string }): Promise<void>;
	},
): Promise<{ runId: string } | { cause: unknown }> {
	try {
		const run = held.trigger
			? await steps.scheduled(withStarter(held), held.trigger)
			: await steps.run({ ...withStarter(held), spaceId: held.spaceId });
		await steps.ended(endOf(held, how, { runId: run.id }));
		return { runId: run.id };
	} catch (cause) {
		await steps.ended(endOf(held, how, { error: wordsFor(cause) }));
		return { cause };
	}
}
