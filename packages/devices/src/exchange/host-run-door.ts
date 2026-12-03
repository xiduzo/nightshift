import { ROLE_REFUSAL, RoleRefusal } from "@nightshift/auth";
import {
	type Engine,
	type HeldStartView,
	type OwnDevice,
	type PersonActor,
	permissionOf,
	type RunCommandInput,
	type RunSummary,
	SpaceNotFound,
	type StartRunInput,
} from "@nightshift/engine";
import { PROJECT_NOT_FOUND } from "@nightshift/engine/projects";
import { Refusal } from "@nightshift/refusal";
import { ORPCError } from "@orpc/server";
import type { Caller } from "../contract";

type Command = RunCommandInput & { runId: string };

export function hostRunDoor(engine: Pick<Engine, "runs" | "space">) {
	const actorOf = (caller: Caller): PersonActor => ({
		personId: caller.personId,
		door: "device-key",
	});

	async function asCaller<T>(
		work: () => Promise<T>,
		refused: (error: unknown) => boolean,
	): Promise<T> {
		try {
			return await work();
		} catch (error) {
			if (refused(error)) {
				throw new ORPCError("FORBIDDEN", { message: ROLE_REFUSAL.message });
			}
			throw error;
		}
	}
	const byRole = (error: unknown) => error instanceof RoleRefusal;
	const byRoleOrSpace = (error: unknown) =>
		byRole(error) || error instanceof SpaceNotFound;

	return {
		actorOf,
		open: async (caller: Caller, command: Command): Promise<void> => {
			await asCaller(
				() =>
					engine.runs.open(actorOf(caller), {
						runId: command.runId,
						need: permissionOf(command.kind),
					}),
				byRole,
			);
		},
		act: (caller: Caller, spaceId: string, command: Command): Promise<void> =>
			asCaller(
				() =>
					engine.runs.act(actorOf(caller), {
						runId: command.runId,
						spaceId,
						action: command,
					}),
				byRole,
			),
		start: (
			caller: Caller,
			input: StartRunInput & { spaceId: string },
		): Promise<RunSummary> =>
			asCaller(() => engine.runs.start(actorOf(caller), input), byRoleOrSpace),
		heldStarts: (
			caller: Caller,
			input: { spaceId: string; projectId?: string },
		): Promise<HeldStartView[]> =>
			asCaller(
				() => engine.runs.listHeld(actorOf(caller), input),
				byRoleOrSpace,
			),
		startHeldNow: (
			caller: Caller,
			input: { spaceId: string; holdId: string },
		): Promise<{ runId: string }> =>
			asCaller(
				() => engine.runs.startHeldNow(actorOf(caller), input),
				byRoleOrSpace,
			),
		cancelHeld: (
			caller: Caller,
			input: { spaceId: string; holdId: string },
		): Promise<void> =>
			asCaller(
				() => engine.runs.cancelHeld(actorOf(caller), input),
				byRoleOrSpace,
			),
		async devices(
			caller: Caller,
			input: { spaceId: string; projectId: string },
		): Promise<OwnDevice[]> {
			try {
				return await engine
					.space(input.spaceId, actorOf(caller))
					.listDevices(input.projectId);
			} catch (error) {
				if (error instanceof SpaceNotFound) {
					throw new Refusal("not-found", PROJECT_NOT_FOUND);
				}
				throw error;
			}
		},
	};
}
