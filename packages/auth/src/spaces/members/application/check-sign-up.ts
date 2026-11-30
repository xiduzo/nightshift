import { INVITATION_NOT_VALID, INVITATION_ONLY } from "../domain/members";
import type { InvitationStore, PersonStore } from "./ports";

export type CheckSignUpPorts = {
	personStore: Pick<PersonStore, "hasAnyone">;
	invitationStore: Pick<InvitationStore, "isOpen">;
};

export type CheckSignUp = {
	body: { email?: unknown; invitationId?: unknown };
	now: number;
};

export const checkSignUp =
	(ports: CheckSignUpPorts) =>
	async (request: CheckSignUp): Promise<string | null> => {
		if (!(await ports.personStore.hasAnyone())) return null;
		const { body } = request;
		const email =
			typeof body.email === "string" ? body.email.toLowerCase() : "";
		const id = typeof body.invitationId === "string" ? body.invitationId : "";
		if (!id) return INVITATION_ONLY;
		const open = await ports.invitationStore.isOpen({
			id,
			email,
			now: request.now,
		});
		return open ? null : INVITATION_NOT_VALID;
	};
