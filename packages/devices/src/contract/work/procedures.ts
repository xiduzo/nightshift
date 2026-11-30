import { z } from "zod";
import { described, describedStream, relay } from "../procedure";
import { workDeliverySchema, workReplySchema, workRequestSchema } from "./work";

export const workProcedures = {
	work: relay
		.route({
			summary:
				"Streams the calls a Host sends to a placed Device, and their cancels.",
		})
		.input(
			z.object({
				running: z.array(z.string().min(1).max(64)).max(1_000),
			}),
		)
		.output(describedStream(workDeliverySchema)),
	call: relay
		.route({
			summary:
				"Calls another of the Person's Devices through this Host and streams its replies.",
		})
		.input(
			z.object({
				deviceId: z.string().min(1).max(64),
				request: workRequestSchema,
				stopId: z.string().min(1).max(64).optional(),
			}),
		)
		.output(describedStream(workReplySchema)),
	stop: relay
		.route({
			summary:
				"Stops a call a Walker made through this Host. Its stream ends after the Device's cleanup.",
		})
		.input(z.object({ id: z.string().min(1).max(64) }))
		.output(described(z.object({ known: z.boolean() }))),
	reachable: relay
		.route({
			summary:
				"Says whether one of the Person's Devices, or this Host, takes work now.",
		})
		.input(z.object({ deviceId: z.string().min(1).max(64) }))
		.output(described(z.boolean())),
	workReply: relay
		.route({
			summary: "Takes the answers of a placed Device to a call it took.",
		})
		.input(
			z.object({
				id: z.string().min(1).max(64),
				replies: z.array(workReplySchema).max(1_000),
				done: z.boolean(),
			}),
		)
		.output(described(z.object({ known: z.boolean() }))),
};
