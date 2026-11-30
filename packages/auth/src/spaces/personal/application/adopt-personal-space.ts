import {
	notHere,
	notPersonal,
	OWN_PLACE,
	personalSpaceName,
	type RowBatch,
} from "../domain/personal-space";
import type { PersonalSpaceStore } from "./ports";

export type AdoptPersonalSpacePorts = {
	personalSpaceStore: Pick<
		PersonalSpaceStore,
		"personalSpaceId" | "exists" | "membershipId" | "adoptRows"
	>;
	newId: () => string;
};

export type AdoptPersonalSpace = { personId: string; from: string; to: string };

export const adoptPersonalSpace =
	(ports: AdoptPersonalSpacePorts) =>
	async (request: AdoptPersonalSpace): Promise<RowBatch> => {
		const { personId, from, to } = request;
		const store = ports.personalSpaceStore;
		if ((await store.personalSpaceId(personId)) !== from) {
			throw new Error(notPersonal(from, personId));
		}
		if (from === to) throw new Error(OWN_PLACE);
		if (!(await store.exists(to))) throw new Error(notHere(to));
		const membershipId = await store.membershipId(to, personId);
		return store.adoptRows({
			personId,
			from,
			to,
			name: personalSpaceName(),
			membershipId,
			newMembershipId: ports.newId(),
		});
	};
