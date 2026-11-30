import { offerCapsSchema, offerRefSchema } from "@nightshift/devices";
import { z } from "zod";

import { output } from "../output";
import { ownerProcedure } from "../procedures";
import { offerListSchema } from "./schemas";

export const offers = {
	list: ownerProcedure
		.route({
			summary:
				"Lists this computer's Offers, with their runs, and the Spaces it can offer to.",
		})
		.output(output(offerListSchema))
		.handler(async ({ context }) => ({
			offers: await context.offers.list(),
			spaces: await context.offers.spaces(),
		})),
	make: ownerProcedure
		.route({
			summary:
				"Offers one of this computer's profiles to a Space, or changes its caps.",
		})
		.output(output(z.void()))
		.input(offerRefSchema.extend(offerCapsSchema.shape))
		.handler(({ context, input }) =>
			context.offers.make(input, context.session.user.id),
		),
	withdraw: ownerProcedure
		.route({ summary: "Withdraws an Offer. Its running steps end as stopped." })
		.output(output(z.void()))
		.input(offerRefSchema)
		.handler(({ context, input }) =>
			context.offers.withdraw(input, context.session.user.id),
		),
};
