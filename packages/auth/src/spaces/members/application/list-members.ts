import type { Role } from "../../roles";
import type { InvitationStore, MemberStore } from "./ports";

export type SpaceMember = {
	id: string;
	personId: string;
	name: string;
	email: string;
	role: Role;
	joinedAt: number;
};

export type PendingInvitation = {
	id: string;
	email: string;
	role: Role;
	inviterName: string;
	expiresAt: number;
};

export type ListMembersPorts = {
	memberStore: Pick<MemberStore, "membersOf">;
	invitationStore: Pick<InvitationStore, "pendingOf">;
};

export type ListMembers = { spaceId: string; now: number };

export const listMembers =
	(ports: ListMembersPorts) =>
	async (
		request: ListMembers,
	): Promise<{ members: SpaceMember[]; invitations: PendingInvitation[] }> => {
		const members = await ports.memberStore.membersOf(request.spaceId);
		const invitations = await ports.invitationStore.pendingOf(
			request.spaceId,
			request.now,
		);
		return { members, invitations };
	};
