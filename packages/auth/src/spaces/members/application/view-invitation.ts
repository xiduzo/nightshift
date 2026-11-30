import type { Role } from "../../roles";
import { type InvitationStatus, invitationStatus } from "../domain/members";
import type { InvitationStore, PersonStore } from "./ports";

export type InvitationView = {
	id: string;
	spaceName: string;
	email: string;
	role: Role;
	inviterName: string;
	status: InvitationStatus;
	hasAccount: boolean;
};

export type StoredInvitation = Omit<InvitationView, "status" | "hasAccount"> & {
	status: string;
	expiresAt: number;
};

export type ViewInvitationPorts = {
	invitationStore: Pick<InvitationStore, "find">;
	personStore: Pick<PersonStore, "hasAccount">;
};

export type ViewInvitation = { id: string; now: number };

export const viewInvitation =
	(ports: ViewInvitationPorts) =>
	async (request: ViewInvitation): Promise<InvitationView | null> => {
		const found = await ports.invitationStore.find(request.id);
		if (!found) return null;
		const hasAccount = await ports.personStore.hasAccount(
			found.email.toLowerCase(),
		);
		return {
			id: found.id,
			spaceName: found.spaceName,
			email: found.email,
			role: found.role,
			inviterName: found.inviterName,
			status: invitationStatus(found, request.now),
			hasAccount,
		};
	};
