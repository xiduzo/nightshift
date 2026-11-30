import type { FlowVariableDef, VariableType } from "@nightshift/flows";

import type { RunDetail, StepSummary } from "@/shared/api";
import {
	calledFlowName,
	calledFlowOf,
	type ItemScope,
	itemsOf,
	type RunFlows,
	scopeKey,
} from "../steps";

export type VariableChange = RunDetail["variables"][number];

export type VariableRow = {
	name: string;
	type: VariableType | undefined;
	description: string | undefined;
	last: VariableChange;
	history: VariableChange[];
};

export type VariableGroup = {
	scope: ItemScope;
	key: string;
	rows: VariableRow[];
};

export function variableGroups(
	run: RunFlows & Pick<RunDetail, "variables">,
	steps: readonly StepSummary[],
): VariableGroup[] {
	const byScope = new Map<
		string,
		{ scope: ItemScope; changes: VariableChange[] }
	>();
	for (const change of run.variables) {
		const scope: ItemScope = change.scope
			? { parentStepId: change.scope.parentStepId, itemId: change.scope.itemId }
			: null;
		const key = scopeKey(scope);
		let group = byScope.get(key);
		if (!group) {
			group = { scope, changes: [] };
			byScope.set(key, group);
		}
		group.changes.push(change);
	}
	const groups = [...byScope.entries()].map(([key, { scope, changes }]) => ({
		scope,
		key,
		rows: rowsOf(changes, declaredIn(run, steps, scope)),
	}));
	return [
		...groups.filter((group) => group.scope === null),
		...groups.filter((group) => group.scope !== null),
	];
}

function declaredIn(
	run: RunFlows,
	steps: readonly StepSummary[],
	scope: ItemScope,
): readonly FlowVariableDef[] {
	if (scope === null) return run.flow.variables ?? [];
	const parent = steps.find((step) => step.id === scope.parentStepId);
	if (!parent) return [];
	return calledFlowOf(run, steps, parent)?.variables ?? [];
}

function rowsOf(
	changes: readonly VariableChange[],
	declared: readonly FlowVariableDef[],
): VariableRow[] {
	const histories = new Map<string, VariableChange[]>();
	for (const change of changes) {
		const history = histories.get(change.name) ?? [];
		history.push(change);
		histories.set(change.name, history);
	}
	const order = [
		...declared.map((def) => def.name).filter((name) => histories.has(name)),
		...[...histories.keys()].filter(
			(name) => !declared.some((def) => def.name === name),
		),
	];
	return order.flatMap((name) => {
		const history = histories.get(name) ?? [];
		const last = history.at(-1);
		if (!last) return [];
		const def = declared.find((one) => one.name === name);
		return [
			{
				name,
				type: def?.type,
				description: def?.description,
				last,
				history,
			},
		];
	});
}

export function scopeLabel(
	run: RunFlows,
	steps: readonly StepSummary[],
	scope: NonNullable<ItemScope>,
): { nodeId: string; item: string | null; flow: string | null } {
	const parent = steps.find((step) => step.id === scope.parentStepId);
	if (!parent) return { nodeId: "call", item: scope.itemId, flow: null };
	const item =
		scope.itemId === null
			? null
			: (itemsOf(parent, steps).find((one) => one.id === scope.itemId)?.title ??
				scope.itemId);
	return {
		nodeId: parent.nodeId,
		item,
		flow: calledFlowName(run, steps, parent) ?? null,
	};
}

export function previewValue(value: unknown, max = 80): string {
	const text =
		typeof value === "string" ? value : (JSON.stringify(value) ?? "");
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}
