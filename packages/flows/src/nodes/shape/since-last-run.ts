import { z } from "zod";
import { type NodeCheck, nodeBase } from "../base";
import {
	type NodeDefinition,
	noOwnColors,
	noSecrets,
	type Position,
} from "../definition";
import { ruleOwnNames } from "../names";

export const sinceLastRunFirstSchema = z.enum(["new", "same"]);

const pathSchema = z.string().min(1).max(200);

export const sinceLastRunNodeSchema = z.object({
	...nodeBase,
	type: z.literal("since-last-run"),
	items: z.string().optional(),
	key: pathSchema.optional(),
	compare: z.array(pathSchema).max(50).optional(),
	value: z.string().optional(),
	when: z.string().optional(),
	scope: z.string().optional(),
	firstRun: sinceLastRunFirstSchema.optional(),
});
export type SinceLastRunNode = z.infer<typeof sinceLastRunNodeSchema>;

export const sinceLastRunOutcomes = ["new", "changed", "same"] as const;

export const sinceLastRunOutputFields = ["outcome", "data", "visit"] as const;

export const MAX_MEMORY_KEYS = 10_000;

export function watchesValue(node: SinceLastRunNode): boolean {
	return node.value !== undefined;
}

export function memoryPath(path: string): string[] {
	const keys = path.split(".");
	return keys.some((key) => key.trim() === "") ? [] : keys;
}

export function checkSinceLastRunNode(
	node: SinceLastRunNode,
	check: NodeCheck,
): void {
	const subject = `Since last run node "${node.id}"`;
	const items = node.items?.trim() ?? "";
	const value = node.value?.trim() ?? "";
	if ((items === "") === (value === "")) {
		check.error(
			items === ""
				? `${subject} needs a list or a value to watch. Give it one of the two.`
				: `${subject} has a list and a value. Keep one of the two.`,
		);
	}
	if (items !== "") check.template(items, "list");
	if (value !== "") check.template(value, "value");
	if (node.scope !== undefined) check.template(node.scope, "scope");
	if (value !== "" && (node.key !== undefined || node.compare !== undefined)) {
		check.error(
			`${subject} watches a value, so it reads no key and no fields to compare. Remove them, or watch a list.`,
		);
	}
	if (value === "" && node.when !== undefined) {
		check.error(
			`${subject} watches a list, so it reads no rule. Remove the rule, or watch a value.`,
		);
	}
	for (const path of [node.key, ...(node.compare ?? [])]) {
		if (path !== undefined && memoryPath(path).length === 0) {
			check.error(
				`${subject} has the path "${path}", which is not valid. Name the fields with dots between them: user.id.`,
			);
		}
	}
	if (node.when !== undefined && node.when.trim() !== "") {
		check.rule(node.when, `The rule of "${node.id}"`, ruleOwnNames);
	}
}

export function sinceLastRunNode(
	id: string,
	position: Position,
): SinceLastRunNode {
	return { id, type: "since-last-run", position, items: "" };
}

export const sinceLastRunDefinition = {
	type: "since-last-run",
	label: "Since last run",
	family: "shape",
	standsIn: true,
	outcomes: () => sinceLastRunOutcomes,
	outcomeColor: noOwnColors,
	outputFields: sinceLastRunOutputFields,
	check: checkSinceLastRunNode,
	texts: [
		{ at: "items" },
		{ at: "value" },
		{ at: "scope" },
		{ at: "when", kind: "rule", also: ruleOwnNames },
	],
	plain: ["key", "compare[]"],
	secrets: noSecrets,
	endsFlow: (_node, outcome) =>
		sinceLastRunOutcomes.some((own) => own === outcome),
	endedLabel: (_node, outcome) => outcome,
	touchesDevice: () => false,
	typedOutputField: () => null,
	mainOutputField: () => "data",
	newNodes: {
		"since-last-run": {
			id: "since-last-run",
			takes: "value",
			create: sinceLastRunNode,
		},
	},
	takeValue: (node, value) => ({ ...node, items: `{{${value.list}}}` }),
	sample: {
		id: "fresh",
		type: "since-last-run",
		position: { x: 0, y: 0 },
		items: "{{feed.data.items}}",
		key: "link",
	},
} satisfies NodeDefinition<
	SinceLastRunNode,
	z.input<typeof sinceLastRunNodeSchema>
>;
