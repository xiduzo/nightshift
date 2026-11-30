import { Refusal } from "@nightshift/refusal";

export class NotOnThisComputer extends Refusal {
	constructor(options?: ErrorOptions) {
		super(
			"conflict",
			"This project is not on this computer. Add its folder here to use it.",
			options,
		);
		this.name = "NotOnThisComputer";
	}
}
