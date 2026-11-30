import { Refusal } from "@nightshift/refusal";

export const NOT_COMPUTER_OWNER_WORDS =
	"Only the owner of this computer can see or change this.";

export class NotComputerOwner extends Refusal {
	constructor() {
		super("forbidden", NOT_COMPUTER_OWNER_WORDS);
		this.name = "NotComputerOwner";
	}
}
