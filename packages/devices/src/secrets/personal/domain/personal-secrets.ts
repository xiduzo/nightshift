import { Refusal } from "@nightshift/refusal";

export const NOT_YOUR_HOME_HOST =
	"This computer keeps no Personal secrets for you. They stay with your home Host.";

export const PERSONAL_DEADLINE_MS = 20_000;

export function ownerOf(caller: {
	personId: string;
	device: { homeHost: string | null };
}): string {
	if (caller.device.homeHost === null) {
		throw new Refusal("forbidden", NOT_YOUR_HOME_HOST);
	}
	return caller.personId;
}
