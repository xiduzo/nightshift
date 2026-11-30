import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import {
	type Actor,
	commandOf,
	type PersonActor,
	permissionOf,
} from "../../../contract";
import type { RunRow } from "../../../log";
import { isTestRun, refuseUnless } from "../../../run-status";
import type { RunFacts, Turns, Walkers } from "../../walk";
import {
	notYourDevice,
	refuseMoveHere,
	signedOut,
	snapshotVersion,
	walksThere,
} from "../domain/move-rules";
import type { MoveDevices, WalkHandover } from "./ports";

export type MoveRunPorts = {
	openRun: Access["openRun"];
	facts: Pick<RunFacts, "state" | "append" | "changed" | "walkerId">;
	turns: Pick<Turns, "hold" | "forget">;
	walkers: Pick<Walkers, "send">;
	devices: Pick<MoveDevices, "target" | "capabilities">;
	handover: Pick<WalkHandover, "keep" | "moved">;
	device: { id: string };
	olderNightShift(name: string): string;
};

export type MoveRun = { runId: string; spaceId?: string; to: string };

export const moveRun =
	(ports: MoveRunPorts) =>
	async (actor: Actor, request: MoveRun): Promise<void> => {
		const { runId: _, spaceId, ...fields } = request;
		const { run, walkedHere } = await ports.openRun(actor, {
			runId: request.runId,
			spaceId,
			need: permissionOf("move"),
		});
		if (!("personId" in actor)) throw signedOut();
		if (!walkedHere) {
			const runState = await ports.facts.state(run.id);
			refuseUnless(
				"move",
				runState.status,
				false,
				runState.end?.result ?? null,
			);
			const command = commandOf({ kind: "move", ...fields });
			if (command) await ports.walkers.send(run, actor, command);
			return;
		}
		await moveHere(ports, run, actor, fields.to);
	};

async function moveHere(
	ports: MoveRunPorts,
	run: RunRow,
	actor: PersonActor,
	to: string,
): Promise<void> {
	const { facts, turns } = ports;
	const runId = run.id;
	const self = await facts.walkerId();
	refuseMoveHere(to, { walkerId: self, deviceId: ports.device.id });
	await turns.hold(runId, async ({ runState, active }) => {
		refuseUnless(
			"move",
			active ? "running" : runState.status,
			true,
			runState.end?.result,
		);
		const target = await ports.devices.target(run, actor, to);
		if (!target) throw notYourDevice();
		const has = await ports.devices.capabilities(target, run);
		const walked = {
			flowVersion: snapshotVersion(run),
			test: isTestRun(runState),
		};
		if (!walksThere(has, walked)) {
			throw new Refusal("conflict", ports.olderNightShift(target.name));
		}
		await ports.handover.keep(runId);
		turns.forget(runId);
		const moved = await facts.append({
			type: "WalkerMoved",
			runId,
			payload: { from: self, to, by: actor.personId },
		});
		await ports.handover.moved(moved);
		facts.changed(runId);
	});
}
