import type { DeviceKeyAccess, Permissions, Role } from "@nightshift/auth";

export type Caller = DeviceKeyAccess & {
	readonly device: {
		readonly name: string;
		readonly homeHost: string | null;
	};
	spaces(): Promise<string[]>;
	roleIn(spaceId: string): Promise<Role | null>;
	member(spaceId: string): Promise<boolean>;
	may(spaceId: string, need: Permissions, words?: string): Promise<void>;
};
