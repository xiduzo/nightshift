import type { MemberStore } from "./ports";

export type AddMembershipPorts = {
	memberStore: Pick<MemberStore, "add">;
	newId: () => string;
};

export type AddMembership = { spaceId: string; personId: string; role: string };

export const addMembership =
	(ports: AddMembershipPorts) =>
	async (request: AddMembership): Promise<void> => {
		await ports.memberStore.add({ id: ports.newId(), ...request });
	};
