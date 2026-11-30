import { Refusal } from "@nightshift/refusal";
import type { Actor } from "../../contract";
import type { AnsweredGate } from "../../read";
import {
	answeredOrder,
	INBOX_KEEP_MS,
	INBOX_SIGNED_OUT,
} from "../domain/inbox-order";
import type { GateLists, MemberSpaces } from "./ports";

export type InboxAnsweredGate = AnsweredGate & { spaceName: string };

export type ListAnsweredInboxPorts = {
	spaces: MemberSpaces;
	gates: Pick<GateLists, "answered">;
	now(): number;
};

export const listAnsweredInbox =
	(ports: ListAnsweredInboxPorts) =>
	async (actor: Actor): Promise<InboxAnsweredGate[]> => {
		if (!("personId" in actor)) {
			throw new Refusal("signed-out", INBOX_SIGNED_OUT);
		}
		const since = ports.now() - INBOX_KEEP_MS;
		const spaces = await ports.spaces.of(actor, {});
		const lists = await Promise.all(
			spaces.map(async (space) =>
				(await ports.gates.answered(space.id, since)).map((gate) => ({
					...gate,
					spaceName: space.name,
				})),
			),
		);
		return answeredOrder(lists.flat());
	};
