import { Refusal } from "@nightshift/refusal";

export class DirtyWorktreeError extends Refusal {
	constructor(message: string) {
		super("conflict", message);
		this.name = "DirtyWorktreeError";
	}
}
