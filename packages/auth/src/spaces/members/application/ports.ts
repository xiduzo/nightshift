import type { PendingInvitation, SpaceMember } from "./list-members";
import type { StoredInvitation } from "./view-invitation";

export type PersonStore = {
	hasAnyone(): Promise<boolean>;
	hasRole(role: string): Promise<boolean>;
	roleOf(personId: string): Promise<string | null>;
	setRole(personId: string, role: string): Promise<void>;
	hasAccount(email: string): Promise<boolean>;
	names(ids: readonly string[]): Promise<Map<string, string>>;
	contact(personId: string): Promise<{ name: string; email: string } | null>;
};

export type InvitationStore = {
	isOpen(request: { id: string; email: string; now: number }): Promise<boolean>;
	find(id: string): Promise<StoredInvitation | null>;
	pendingOf(spaceId: string, now: number): Promise<PendingInvitation[]>;
};

export type MemberStore = {
	membersOf(spaceId: string): Promise<SpaceMember[]>;
	roster(
		spaceId: string,
	): Promise<{ id: string; name: string; role: string }[]>;
	membershipOf(
		spaceId: string,
		personId: string,
	): Promise<{ id: string; role: string } | null>;
	add(membership: {
		id: string;
		spaceId: string;
		personId: string;
		role: string;
	}): Promise<void>;
	setRole(membershipId: string, role: string): Promise<void>;
	remove(spaceIds: readonly string[], personId: string): Promise<void>;
};
