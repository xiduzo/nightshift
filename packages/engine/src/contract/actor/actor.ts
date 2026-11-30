export type Door = "session" | "device-key" | "command";

export type PersonActor = { personId: string; door: Door };

export type NightShiftActor = { nightShift: true };

export type Actor = PersonActor | NightShiftActor;

export const NIGHT_SHIFT: NightShiftActor = { nightShift: true };

export function personOf(actor: Actor): string | null {
	return "personId" in actor ? actor.personId : null;
}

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
