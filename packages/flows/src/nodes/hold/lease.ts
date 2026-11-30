import { z } from "zod";
import { holdScopeSchema, type NodeCheck, nodeBase } from "../base";
import {
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	noSecrets,
	type Position,
	takesNoValue,
} from "../definition";

export const leaseNodeSchema = z.object({
	...nodeBase,
	type: z.literal("lease"),
	name: z.string().min(1),
	waitMinutes: z.number().int().nonnegative().optional(),
	ttlMinutes: z.number().int().min(2).optional(),
	scope: holdScopeSchema.optional(),
});
export type LeaseNode = z.infer<typeof leaseNodeSchema>;

export const DEFAULT_LEASE_TTL_MINUTES = 30;

export const leaseOutcomes = ["held", "busy"] as const;

export const leaseOutputFields = [
	"outcome",
	"name",
	"holder",
	"holder_title",
	"waited_minutes",
	"visit",
] as const;

export function leaseSection(node: LeaseNode): string | null {
	return typeof node.scope === "object" ? node.scope.section : null;
}

export function checkLeaseNode(node: LeaseNode, check: NodeCheck): void {
	check.template(node.name, "name");
	const section = leaseSection(node);
	if (section !== null) {
		const nodes = check.section(section);
		if (nodes === null) {
			check.error(
				`Lease node "${node.id}" holds its lease until the run leaves the Section "${section}", but the flow has no such Section. Pick a Section, or hold the lease for the whole run.`,
			);
		} else if (!nodes.includes(node.id)) {
			check.error(
				`Lease node "${node.id}" holds its lease for the Section "${section}", but it is not in that Section. Move the node into the Section, or pick the Section it is in.`,
			);
		}
	}
	if (node.timeoutMinutes !== undefined) {
		check.warning(
			`Lease node "${node.id}" does not use its timeout. Set how long it waits with waitMinutes.`,
		);
	}
}

export function leaseNode(id: string, position: Position): LeaseNode {
	return { id, type: "lease", position, name: "" };
}

export const leaseDefinition = {
	type: "lease",
	label: "Lease",
	family: "hold",
	standsIn: false,
	outcomes: () => leaseOutcomes,
	outcomeColor: noOwnColors,
	outputFields: leaseOutputFields,
	check: checkLeaseNode,
	texts: [{ at: "name" }],
	plain: ["scope.section"],
	secrets: noSecrets,
	endsFlow: (_node, outcome) => outcome === "held",
	endedLabel: noEndedLabel,
	touchesDevice: () => false,
	typedOutputField: () => null,
	mainOutputField: () => "holder",
	newNodes: { lease: { id: "lease", takes: "nothing", create: leaseNode } },
	takeValue: takesNoValue,
	sample: {
		id: "own_branch",
		type: "lease",
		position: { x: 0, y: 0 },
		name: "branch:{{pr.data.head}}",
		waitMinutes: 30,
	},
} satisfies NodeDefinition<LeaseNode, z.input<typeof leaseNodeSchema>>;
