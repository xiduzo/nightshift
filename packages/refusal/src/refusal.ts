export type RefusalKind =
	| "invalid"
	| "signed-out"
	| "forbidden"
	| "not-found"
	| "conflict"
	| "unavailable";

export class Refusal extends Error {
	constructor(
		readonly kind: RefusalKind,
		message: string,
		options?: ErrorOptions,
	) {
		super(message, options);
		this.name = "Refusal";
	}
}

export const FAILURE_MESSAGE =
	"Something went wrong. Night Shift saved the details. Try again.";

export function wordsFor(error: unknown): string {
	return error instanceof Refusal ? error.message : FAILURE_MESSAGE;
}
