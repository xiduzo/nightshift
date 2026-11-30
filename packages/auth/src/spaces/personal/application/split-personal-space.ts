import {
	hereAlready,
	notPersonal,
	personalSlug,
	personalSpaceName,
	type RowBatch,
} from "../domain/personal-space";
import type { PersonalSpaceStore } from "./ports";

export type SplitPersonalSpacePorts = {
	personalSpaceStore: Pick<
		PersonalSpaceStore,
		"personalSpaceId" | "exists" | "spaceIdBySlug" | "splitRows"
	>;
	newId: () => string;
};

export type SplitPersonalSpace = {
	personId: string;
	from: string;
	to: string;
	hostName: string;
};

export const splitPersonalSpace =
	(ports: SplitPersonalSpacePorts) =>
	async (request: SplitPersonalSpace): Promise<RowBatch> => {
		const { personId, from, to, hostName } = request;
		const store = ports.personalSpaceStore;
		if ((await store.personalSpaceId(personId)) !== from) {
			throw new Error(notPersonal(from, personId));
		}
		if (await store.exists(to)) throw new Error(hereAlready(to));
		const slug = personalSlug(personId);
		const taken = (await store.spaceIdBySlug(slug)) !== null;
		return store.splitRows({
			personId,
			from,
			to,
			name: personalSpaceName(),
			slug: taken ? `${slug}-${to}` : slug,
			membershipId: ports.newId(),
			fromName: personalSpaceName(hostName),
		});
	};
