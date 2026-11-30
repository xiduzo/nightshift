import {
	type Engine,
	GateClosedError,
	NeedsApp,
	type PersonActor,
} from "@nightshift/engine";
import type { ORPCErrorConstructorMap } from "@orpc/server";
import type { z } from "zod";

import type { gateAnswerSchema } from "./schemas";

export const answerRefusals = {
	GATE_CLOSED: { status: 409, message: "This Gate does not wait anymore." },
	NEEDS_APP: {
		status: 403,
		message: "Open this Gate in Night Shift to answer it.",
	},
	NOT_FOUND: {
		status: 404,
		message: "This Gate is not in one of your Spaces.",
	},
} as const;

type AnswerRefusals = ORPCErrorConstructorMap<typeof answerRefusals>;

export async function answerGate(
	gates: Pick<Engine["gates"], "answer">,
	actor: PersonActor,
	input: z.output<typeof gateAnswerSchema>,
	errors: AnswerRefusals,
): Promise<void> {
	const { via = "_OTHER", ...answer } = input;
	try {
		await gates.answer(actor, { ...answer, via });
	} catch (error) {
		if (error instanceof GateClosedError) {
			throw errors.GATE_CLOSED({ cause: error });
		}
		if (error instanceof NeedsApp) throw errors.NEEDS_APP({ cause: error });
		throw error;
	}
}
