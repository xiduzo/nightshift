import { Refusal } from "@nightshift/refusal";

export const RUN_NOT_FOUND_WORDS = "Night Shift cannot find this run.";

export const SPACE_NOT_FOUND_WORDS = "That Space does not exist.";

export class RunNotFound extends Refusal {
	constructor() {
		super("not-found", RUN_NOT_FOUND_WORDS);
		this.name = "RunNotFound";
	}
}

export class SpaceNotFound extends Refusal {
	constructor() {
		super("not-found", SPACE_NOT_FOUND_WORDS);
		this.name = "SpaceNotFound";
	}
}
