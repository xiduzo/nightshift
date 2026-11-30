import { personalSlug, personalSpaceName } from "../domain/personal-space";
import type { PersonalSpaceStore } from "./ports";

export type EnsurePersonalSpacePorts = {
	personalSpaceStore: Pick<PersonalSpaceStore, "personalSpaceId" | "create">;
	newId: () => string;
};

export type EnsurePersonalSpace = { personId: string };

export const ensurePersonalSpace =
	(ports: EnsurePersonalSpacePorts) =>
	async (request: EnsurePersonalSpace): Promise<string> => {
		const { personId } = request;
		const found = await ports.personalSpaceStore.personalSpaceId(personId);
		if (found) return found;
		const id = ports.newId();
		await ports.personalSpaceStore.create({
			id,
			name: personalSpaceName(),
			slug: personalSlug(personId),
			personId,
			membershipId: ports.newId(),
		});
		return id;
	};
