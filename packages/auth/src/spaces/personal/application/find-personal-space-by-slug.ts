import { personalSlug } from "../domain/personal-space";
import type { PersonalSpaceStore } from "./ports";

export type FindPersonalSpaceBySlugPorts = {
	personalSpaceStore: Pick<PersonalSpaceStore, "spaceIdBySlug">;
};

export type FindPersonalSpaceBySlug = { personId: string };

export const findPersonalSpaceBySlug =
	(ports: FindPersonalSpaceBySlugPorts) =>
	async (request: FindPersonalSpaceBySlug): Promise<string | null> =>
		ports.personalSpaceStore.spaceIdBySlug(personalSlug(request.personId));
