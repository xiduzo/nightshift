import type { Role } from "../roles";

export type SpaceStore = {
	spacesOf(
		personId: string,
	): Promise<{ id: string; name: string; personal: boolean; role: Role }[]>;
	roleOf(personId: string, spaceId: string): Promise<Role | null>;
	exists(spaceId: string): Promise<boolean>;
	ids(): Promise<string[]>;
	mirror(space: { id: string; name: string }): Promise<void>;
};
