import { z } from "zod";
import { holdScopeSchema, type NodeCheck, nodeBase } from "../base";
import {
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	type Position,
	takesNoValue,
} from "../definition";
import { secretNameSchema } from "../names";
import { placed, placedPlain } from "../profile";

export const serviceReadySchema = z.object({
	command: z.string().min(1).optional(),
	url: z.string().min(1).optional(),
	everySeconds: z.number().int().positive().optional(),
	timeoutMinutes: z.number().int().positive().optional(),
});

export const serviceNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("service"),
	start: z.string().min(1),
	ready: serviceReadySchema,
	stop: z.string().min(1).optional(),
	scope: holdScopeSchema.optional(),
	secrets: z.array(secretNameSchema).optional(),
});
export type ServiceNode = z.infer<typeof serviceNodeSchema>;

export const DEFAULT_SERVICE_EVERY_SECONDS = 2;
export const DEFAULT_SERVICE_TIMEOUT_MINUTES = 5;

export const serviceOutcomes = ["ready", "failed"] as const;

export const serviceOutputFields = [
	"outcome",
	"data",
	"log_tail",
	"visit",
] as const;

export function serviceSection(node: ServiceNode): string | null {
	return typeof node.scope === "object" ? node.scope.section : null;
}

export function checkServiceNode(node: ServiceNode, check: NodeCheck): void {
	check.commandTemplate(node.start, "start command");
	if ((node.ready.command === undefined) === (node.ready.url === undefined)) {
		check.error(
			`Service node "${node.id}" needs one ready check: a command or a URL.`,
		);
	}
	if (node.ready.command !== undefined) {
		check.commandTemplate(node.ready.command, "ready command");
	}
	if (node.ready.url !== undefined) check.template(node.ready.url, "ready URL");
	if (node.stop !== undefined) check.commandTemplate(node.stop, "stop command");
	const secrets = new Set<string>();
	for (const name of node.secrets ?? []) {
		if (secrets.has(name)) {
			check.error(
				`Service node "${node.id}" names the secret ${name} more than once.`,
			);
		}
		secrets.add(name);
	}
	const section = serviceSection(node);
	if (section !== null) {
		const nodes = check.section(section);
		if (nodes === null) {
			check.error(
				`Service node "${node.id}" runs until the run leaves the Section "${section}", but the flow has no such Section. Pick a Section, or run the service for the whole run.`,
			);
		} else if (!nodes.includes(node.id)) {
			check.error(
				`Service node "${node.id}" runs for the Section "${section}", but it is not in that Section. Move the node into the Section, or pick the Section it is in.`,
			);
		}
	}
	if (node.timeoutMinutes !== undefined) {
		check.warning(
			`Service node "${node.id}" does not use its timeout. Set how long it waits for the service with ready.timeoutMinutes.`,
		);
	}
}

export function serviceNode(id: string, position: Position): ServiceNode {
	return { id, type: "service", position, start: "", ready: { url: "" } };
}

export const serviceDefinition = {
	type: "service",
	label: "Service",
	family: "hold",
	standsIn: false,
	outcomes: () => serviceOutcomes,
	outcomeColor: noOwnColors,
	outputFields: serviceOutputFields,
	check: checkServiceNode,
	texts: [
		{ at: "start", kind: "command" },
		{ at: "ready.command", kind: "command" },
		{ at: "ready.url" },
		{ at: "stop", kind: "command" },
	],
	plain: [...placedPlain, "scope.section"],
	secrets: (node) => node.secrets ?? [],
	endsFlow: (_node, outcome) => outcome === "ready",
	endedLabel: noEndedLabel,
	touchesDevice: () => true,
	typedOutputField: () => null,
	mainOutputField: () => "data",
	newNodes: {
		service: { id: "service", takes: "nothing", create: serviceNode },
	},
	takeValue: takesNoValue,
	sample: {
		id: "stack",
		type: "service",
		position: { x: 0, y: 0 },
		start: "docker compose up -d",
		ready: { url: "http://127.0.0.1:8080/health", timeoutMinutes: 5 },
		stop: "docker compose down",
	},
} satisfies NodeDefinition<ServiceNode, z.input<typeof serviceNodeSchema>>;
