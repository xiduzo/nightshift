import { z } from "zod";
import {
	described,
	deviceId,
	deviceName,
	machineFingerprintSchema,
	procedure,
	sync,
} from "../procedure";
import {
	hostHelloSchema,
	pairingRedeemedSchema,
	pairingStartSchema,
	phoneSchema,
} from "./links";

export const linkProcedures = {
	hello: sync
		.route({
			summary:
				"Opens a paired Device's link: who the Host is and its addresses now.",
		})
		.output(described(hostHelloSchema)),
	heartbeat: sync
		.route({
			summary: "Keeps a paired Device online, with the Host's facts now.",
		})
		.output(described(hostHelloSchema)),
	phones: sync
		.route({
			summary: "Lists the phones of a paired Device's Person on this Host.",
		})
		.output(described(z.array(phoneSchema))),
	removePhone: sync
		.route({
			summary: "Signs out one phone of a paired Device's Person on this Host.",
		})
		.errors({ NOT_FOUND: { status: 404 } })
		.input(z.object({ id: z.string().min(1) }))
		.output(described(z.void())),
	leave: sync
		.route({
			summary:
				"Removes a paired Device's own access here: it leaves this Host.",
		})
		.output(described(z.void())),
};

export const pairingProcedures = {
	start: procedure
		.route({
			summary:
				"Gives a joining Device a pairing code for its Person to approve.",
		})
		.input(
			z.object({
				deviceId,
				name: deviceName,
				platform: z.string().trim().min(1).max(32),
				machine: machineFingerprintSchema.optional(),
				home: z.boolean(),
			}),
		)
		.output(described(pairingStartSchema)),
	redeem: procedure
		.route({
			summary:
				"Answers a joining Device's poll, with its Device key once the code is approved.",
		})
		.input(
			z.object({
				deviceCode: z.string().min(1).max(256),
				deviceId,
				home: z.boolean(),
				address: z.string().url().max(512),
			}),
		)
		.output(described(pairingRedeemedSchema)),
};
