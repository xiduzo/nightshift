import {
	type HeldStartView,
	type OwnDevice,
	runCommandSchema,
	startRunInputSchema,
	startTestInputSchema,
} from "@nightshift/engine";
import { nameSchema, permissionModeSchema } from "@nightshift/flows";
import { z } from "zod";
import { offerCapsSchema, offerRefSchema } from "../offers";
import { personalMergeInputSchema, personalMergeSchema } from "../personal";
import {
	described,
	describedStream,
	deviceName,
	exact,
	machineFingerprintSchema,
	sync,
} from "../procedure";
import { answerCostsBatchSchema, answerCostsInputSchema } from "./answers";
import { runRowsSchema, syncCursorsSchema } from "./rows";
import {
	commandBatchSchema,
	pendingBatchSchema,
	syncBatchSchema,
} from "./sync";

const leaseName = z.string().min(1).max(500);

const leaseAnswerSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("held") }),
	z.object({
		kind: z.literal("busy"),
		holder: z.object({
			runId: z.string(),
			runTitle: z.string(),
			walkerId: z.string(),
			since: z.number(),
		}),
	}),
]);

export const addedProjectSchema = z.object({ projectId: z.string().min(1) });

const runStartInput = startRunInputSchema.and(
	z.object({ spaceId: z.string().min(1) }),
);

const testStartInput = startTestInputSchema.extend({
	spaceId: z.string().min(1),
});

const heldStartSchema = exact<HeldStartView>()(
	z.object({
		holdId: z.string(),
		projectId: z.string(),
		scheduleId: z.string().nullable(),
		flowName: z.string().nullable(),
		startedBy: z.string().nullable(),
		at: z.number(),
		startAt: z.number(),
		latest: z.number(),
		share: z.number(),
	}),
);

const heldInput = z.object({
	spaceId: z.string().min(1),
	holdId: z.string().min(1).max(64),
});

const runCommandInput = runCommandSchema({ runId: z.string().min(1) });

const ownDeviceSchema = exact<OwnDevice>()(
	z.object({
		deviceId: z.string(),
		name: z.string(),
		thisDevice: z.boolean(),
		offers: z.array(z.string()).optional(),
		dev: z.boolean().optional(),
		ownerName: z.string().optional(),
		online: z.boolean(),
		hasClone: z.boolean(),
		profiles: z
			.array(
				z.object({
					id: z.string(),
					name: z.string(),
					kind: z.enum(["agent", "model"]),
					permissionMode: permissionModeSchema.optional(),
				}),
			)
			.optional(),
	}),
);

export const syncProcedures = {
	stream: sync
		.route({
			summary:
				"Streams the rows of other Walkers after a Device's cursors, then each new batch.",
		})
		.input(z.object({ cursors: syncCursorsSchema }))
		.output(describedStream(syncBatchSchema)),
	push: sync
		.route({ summary: "Takes the rows of the runs a paired Device walks." })
		.input(runRowsSchema)
		.output(described(z.object({ events: z.number() }))),
	command: sync
		.route({
			summary:
				"Sends a person's action on a run walked elsewhere to its Walker.",
		})
		.input(runCommandInput)
		.output(described(z.void())),
	commandDone: sync
		.route({
			summary: "Takes a Walker's report that it applied a command, or why not.",
		})
		.input(
			z.object({
				id: z.string().min(1),
				error: z.string().max(2_000).nullable(),
			}),
		)
		.output(described(z.void())),
	commands: sync
		.route({
			summary:
				"Streams the Commands that wait for a Device, then the whole set each time it changes.",
		})
		.input(z.object({}).default({}))
		.output(describedStream(commandBatchSchema)),
	pending: sync
		.route({
			summary:
				"Streams the Commands that wait for other Devices in the Spaces of a Device's Person, then the whole set each time it changes.",
		})
		.input(z.object({}).default({}))
		.output(describedStream(pendingBatchSchema)),
	startRun: sync
		.route({
			summary: "Starts a run placed on another Device. This Host walks it.",
		})
		.input(runStartInput)
		.output(described(z.object({ runId: z.string() }))),
	heldStarts: sync
		.route({
			summary:
				"Lists the starts that wait for a cleaner hour on this Host, of a Space or of one project.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				projectId: z.string().min(1).optional(),
			}),
		)
		.output(described(z.array(heldStartSchema))),
	startHeldNow: sync
		.route({ summary: "Starts a run that waits on this Host now." })
		.input(heldInput)
		.output(described(z.object({ runId: z.string() }))),
	cancelHeld: sync
		.route({ summary: "Removes a start that waits on this Host." })
		.input(heldInput)
		.output(described(z.void())),
	startTest: sync
		.route({
			summary:
				"Starts a test run with pins and skips, placed on another Device. This Host walks it.",
		})
		.input(testStartInput)
		.output(described(z.object({ runId: z.string() }))),
	devices: sync
		.route({
			summary:
				"Lists the Person's Devices for a project: online or not, with a Clone or not.",
		})
		.input(z.object({ spaceId: z.string().min(1), projectId: z.string() }))
		.output(described(z.array(ownDeviceSchema))),
	offer: sync
		.route({
			summary:
				"Publishes a paired Device's Offer of a profile to a Space here, or its new caps.",
		})
		.input(
			offerRefSchema.extend({
				...offerCapsSchema.shape,
				deviceName,
				profileName: nameSchema,
			}),
		)
		.output(described(z.void())),
	withdrawOffer: sync
		.route({
			summary: "Withdraws a paired Device's Offer from a Space here.",
		})
		.input(offerRefSchema)
		.output(described(z.void())),
	addProject: sync
		.route({
			summary:
				"Adds a project to a Space here for a paired Device, by its GitHub repository.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				name: z.string().trim().min(1).max(200),
				remote: z
					.string()
					.min(3)
					.max(300)
					.regex(/^[^\s/:@]+\/\S+$/),
			}),
		)
		.output(described(addedProjectSchema)),
	addWithoutFolder: sync
		.route({
			summary:
				"Adds a project without a folder to a Space here for a paired Device.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				name: z.string().trim().min(1).max(200),
			}),
		)
		.output(described(addedProjectSchema)),
	addClone: sync
		.route({
			summary:
				"Records that a paired Device has a Clone of a project of a Space here.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				projectId: z.string().min(1),
				deviceName,
			}),
		)
		.output(described(z.void())),
	setClones: sync
		.route({
			summary:
				"Sets the Clones a paired Device has of the projects of a Space here.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				projectIds: z.array(z.string().min(1)).max(1000),
				deviceName,
				dev: z.boolean(),
				machine: machineFingerprintSchema.optional(),
			}),
		)
		.output(
			described(
				z.object({
					added: z.array(z.string()),
					removed: z.array(z.string()),
				}),
			),
		),
	mergePersonal: sync
		.route({
			summary:
				"Takes the projects of a home Device's personal Space into the Person's personal Space here.",
		})
		.input(personalMergeInputSchema)
		.output(described(personalMergeSchema)),
	answerCosts: sync
		.route({
			summary:
				"Takes what a paired Device's answers of Night Shift's agents cost, and gives it the costs of its Spaces after its cursors.",
		})
		.input(answerCostsInputSchema)
		.output(described(answerCostsBatchSchema)),
};

export const leaseProcedures = {
	take: sync
		.route({
			summary:
				"Takes a lease of a Space here for a run the Device walks, unless another run holds it.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				name: leaseName,
				runId: z.string().min(1).max(128),
				runTitle: z.string().max(500),
				ttlMs: z.number().int().positive(),
			}),
		)
		.output(described(leaseAnswerSchema)),
	renew: sync
		.route({
			summary:
				"Renews the leases of a run the Device walks, and names those it no longer holds.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				runId: z.string().min(1).max(128),
				names: z.array(leaseName).max(100),
			}),
		)
		.output(described(z.array(z.string()))),
	release: sync
		.route({
			summary:
				"Lets go of the leases of a run the Device walks, by name or all of them.",
		})
		.input(
			z.object({
				spaceId: z.string().min(1),
				runId: z.string().min(1).max(128),
				names: z.array(leaseName).max(100).optional(),
			}),
		)
		.output(described(z.void())),
};
