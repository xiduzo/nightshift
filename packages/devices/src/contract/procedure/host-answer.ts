import { Refusal } from "@nightshift/refusal";
import type { z } from "zod";

export const ODD_HOST_ANSWER =
	"The Host gave an answer that this computer cannot read. Update Night Shift on both computers, then try again.";

export function hostAnswer<S extends z.ZodType>(
	schema: S,
	answer: unknown,
): z.output<S> {
	const read = schema.safeParse(answer);
	if (read.success) return read.data;
	throw new Refusal("unavailable", ODD_HOST_ANSWER, { cause: read.error });
}
