import { Refusal } from "@nightshift/refusal";
import { type Actor, permissionOf } from "../../contract";
import type { inboxOrder, OpenGate } from "../../read";
import { INBOX_SIGNED_OUT } from "../domain/inbox-order";
import type { GateLists, MemberSpaces } from "./ports";

export type InboxGate = OpenGate & { spaceName: string; canAnswer: boolean };

export type ListInboxPorts = {
	spaces: MemberSpaces;
	gates: Pick<GateLists, "open">;
	inboxOrder: typeof inboxOrder;
};

export const listInbox =
	(ports: ListInboxPorts) =>
	async (actor: Actor): Promise<InboxGate[]> => {
		if (!("personId" in actor)) {
			throw new Refusal("signed-out", INBOX_SIGNED_OUT);
		}
		const spaces = await ports.spaces.of(actor, permissionOf("answer"));
		const lists = await Promise.all(
			spaces.map(async (space) =>
				(await ports.gates.open(space.id)).map((gate) => ({
					...gate,
					spaceName: space.name,
					canAnswer: space.allowed,
				})),
			),
		);
		return ports.inboxOrder(lists.flat());
	};
