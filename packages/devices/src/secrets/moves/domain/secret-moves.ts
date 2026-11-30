import { Refusal } from "@nightshift/refusal";
import type { SecretMove, WorkReply } from "../../../contract";

export const NOT_YOUR_OTHER_DEVICE =
	"Night Shift does not know that device as one of yours.";

export const NOT_HOME_FOR_MOVES =
	"Only your home Host moves secrets between your devices.";

export const ONLY_FROM_HOME =
	"This device moves its secrets only when its home Host asks.";

export const ONLY_FOR_OWNER =
	"Only the owner of this device can move its secrets.";

export const CANNOT_MOVE = "This device cannot move its secrets.";

const verbOf = (move: SecretMove) =>
	move.to === "removed" ? "Remove" : "Move";

export function offlineWords(device: string, move: SecretMove): string {
	return `${device} is offline. ${verbOf(move)} it when ${device} is online.`;
}

export function noAnswerWords(device: string): string {
	return `${device} did not answer. Check that ${device} is online, then try again.`;
}

export function refusalOf(
	reply: WorkReply,
	device: string,
	move: SecretMove,
): Refusal | null | undefined {
	if (reply.kind === "result") return null;
	if (reply.kind !== "error") return undefined;
	if (reply.offline) {
		return new Refusal("unavailable", offlineWords(device, move));
	}
	return new Refusal("conflict", reply.message);
}

export type OwnMoves = {
	moveSecret(name: string, to: "personal"): Promise<void>;
	moveToProject(
		name: string,
		from: "computer",
		project: { spaceId: string; projectId: string },
		personId: string,
	): Promise<void>;
	removeSecret(name: string, scope: "computer"): Promise<void>;
};

export async function moveHere(
	own: OwnMoves,
	ownerId: string,
	name: string,
	move: SecretMove,
): Promise<void> {
	switch (move.to) {
		case "personal":
			return own.moveSecret(name, "personal");
		case "project":
			return own.moveToProject(
				name,
				"computer",
				{ spaceId: move.spaceId, projectId: move.projectId },
				ownerId,
			);
		case "removed":
			return own.removeSecret(name, "computer");
	}
}
