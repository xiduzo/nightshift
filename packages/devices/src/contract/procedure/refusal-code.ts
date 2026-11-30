import { NotOnThisComputer } from "@nightshift/engine";
import { Refusal, type RefusalKind } from "@nightshift/refusal";
import { z } from "zod";

export const refusalCodeSchema = z.enum(["not-on-this-computer"]);

export type RefusalCode = z.infer<typeof refusalCodeSchema>;

export function codeOfRefusal(error: unknown): RefusalCode | undefined {
	return error instanceof NotOnThisComputer
		? "not-on-this-computer"
		: undefined;
}

export function refusalOfCode(
	refused: { code?: RefusalCode; kind: RefusalKind; message: string },
	options?: ErrorOptions,
): Refusal {
	return refused.code === "not-on-this-computer"
		? new NotOnThisComputer(options)
		: new Refusal(refused.kind, refused.message, options);
}
