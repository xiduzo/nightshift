export const HOST_ADMIN = "admin";

export const INVITATION_ONLY =
	"New people join by invitation only. Open the invitation link you got.";

export const INVITATION_NOT_VALID =
	"This invitation is not valid for this email. Ask for a new invitation.";

export type MemberChange =
	| {
			kind: "joined";
			spaceId: string;
			personId: string;
			role: string;
			by: string | null;
			invitedBy?: string;
	  }
	| { kind: "removed"; spaceId: string; personId: string; by: string | null }
	| {
			kind: "role";
			spaceId: string;
			personId: string;
			role: string;
			previousRole: string;
			by: string | null;
	  };

export type InvitationStatus =
	| "pending"
	| "accepted"
	| "canceled"
	| "rejected"
	| "expired";

export function invitationStatus(
	invitation: { status: string; expiresAt: number },
	now: number,
): InvitationStatus {
	return invitation.status === "pending" && invitation.expiresAt <= now
		? "expired"
		: (invitation.status as InvitationStatus);
}
