import { randomUUID } from "node:crypto";
import type { Database } from "@nightshift/db";
import { drizzleInvitationStore } from "./adapters/out/drizzle-invitation-store";
import { drizzleMemberStore } from "./adapters/out/drizzle-member-store";
import { drizzlePersonStore } from "./adapters/out/drizzle-person-store";
import { addMembership } from "./application/add-membership";
import { checkSignUp } from "./application/check-sign-up";
import { claimHostAdmin } from "./application/claim-host-admin";
import { hasHostAdmin } from "./application/has-host-admin";
import { isHostAdmin } from "./application/is-host-admin";
import { listMembers } from "./application/list-members";
import { listPersonNames } from "./application/list-person-names";
import type { MemberStore, PersonStore } from "./application/ports";
import { viewInvitation } from "./application/view-invitation";

export type MembersDeps = {
	db: Database;
};

export type Members = {
	hasHostAdmin: ReturnType<typeof hasHostAdmin>;
	isHostAdmin: ReturnType<typeof isHostAdmin>;
	claimHostAdmin: ReturnType<typeof claimHostAdmin>;
	checkSignUp: ReturnType<typeof checkSignUp>;
	viewInvitation: ReturnType<typeof viewInvitation>;
	listMembers: ReturnType<typeof listMembers>;
	listRoster: (request: {
		spaceId: string;
	}) => ReturnType<MemberStore["roster"]>;
	findMembership: (request: {
		spaceId: string;
		personId: string;
	}) => ReturnType<MemberStore["membershipOf"]>;
	addMembership: ReturnType<typeof addMembership>;
	setMembershipRole: (request: {
		membershipId: string;
		role: string;
	}) => ReturnType<MemberStore["setRole"]>;
	removeMemberships: (request: {
		spaceIds: readonly string[];
		personId: string;
	}) => ReturnType<MemberStore["remove"]>;
	listPersonNames: ReturnType<typeof listPersonNames>;
	findPersonContact: (request: {
		personId: string;
	}) => ReturnType<PersonStore["contact"]>;
};

export function wireMembers(deps: MembersDeps): Members {
	const ports = {
		newId: () => randomUUID(),
		personStore: drizzlePersonStore(deps.db),
		invitationStore: drizzleInvitationStore(deps.db),
		memberStore: drizzleMemberStore(deps.db),
	};
	return {
		hasHostAdmin: hasHostAdmin(ports),
		isHostAdmin: isHostAdmin(ports),
		claimHostAdmin: claimHostAdmin(ports),
		checkSignUp: checkSignUp(ports),
		viewInvitation: viewInvitation(ports),
		listMembers: listMembers(ports),
		listRoster: ({ spaceId }) => ports.memberStore.roster(spaceId),
		findMembership: ({ spaceId, personId }) =>
			ports.memberStore.membershipOf(spaceId, personId),
		addMembership: addMembership(ports),
		setMembershipRole: ({ membershipId, role }) =>
			ports.memberStore.setRole(membershipId, role),
		removeMemberships: ({ spaceIds, personId }) =>
			ports.memberStore.remove(spaceIds, personId),
		listPersonNames: listPersonNames(ports),
		findPersonContact: ({ personId }) => ports.personStore.contact(personId),
	};
}
