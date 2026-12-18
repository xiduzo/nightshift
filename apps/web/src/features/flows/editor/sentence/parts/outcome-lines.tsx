import {
	addEdge,
	type Flow,
	type FlowNode,
	nodeOutcomes,
	outcomeColor,
	removeEdge,
	renameOutcome,
} from "@nightshift/flows";
import { Button } from "@nightshift/ui/components/button";
import { Input } from "@nightshift/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@nightshift/ui/components/native-select";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { outcomeStyle } from "../../../outcomes";
import { nameOf } from "../sentence-model";
import type { PartContext } from "./part-context";

const STOPS = "";

export function goTo(
	flow: Flow,
	from: string,
	outcome: string,
	to: string,
): Flow {
	let next = flow;
	for (const edge of flow.edges.filter(
		(each) => each.from === from && each.outcome === outcome,
	))
		next = removeEdge(next, edge.id);
	return to === STOPS ? next : (addEdge(next, from, outcome, to)?.flow ?? next);
}

export function OutcomeLines({
	ctx,
	outcomes = nodeOutcomes(ctx.node),
	renamable,
	onAdd,
}: {
	ctx: PartContext;
	outcomes?: readonly string[];
	renamable?: boolean;
	onAdd?: () => void;
}) {
	const { flow, node, facts, edit } = ctx;
	const targets = flow.nodes.filter((other) => other.id !== node.id);
	const total = facts
		? Object.values(facts.outcomes).reduce((sum, count) => sum + count, 0)
		: 0;
	return (
		<div className="flex flex-col gap-1.5">
			{outcomes.map((outcome, index) => {
				const target =
					flow.edges.find(
						(edge) => edge.from === node.id && edge.outcome === outcome,
					)?.to ?? STOPS;
				const count = facts?.outcomes[outcome] ?? 0;
				return (
					<div key={outcome} className="flex items-center gap-2">
						<span
							className="h-6 w-1 shrink-0 rounded-full"
							style={{
								background: outcomeStyle(outcome, outcomeColor(node, outcome))
									.color,
							}}
						/>
						{renamable && edit ? (
							<Input
								aria-label={`Name of ${outcome}`}
								defaultValue={outcome}
								onBlur={(event) => {
									const name = event.target.value.trim();
									if (name && name !== outcome)
										edit.flow((current) =>
											renameOutcome(current, node.id, index, name),
										);
								}}
								className="h-7 w-28 font-mono text-xs"
							/>
						) : (
							<span className="w-28 truncate font-mono text-xs">{outcome}</span>
						)}
						<span
							className="w-10 text-right font-mono text-xs text-muted-foreground tabular-nums"
							title={total ? `${count} of ${total} visits` : undefined}
						>
							{total ? count : ""}
						</span>
						<ArrowRightIcon className="size-3 shrink-0 text-muted-foreground" />
						<NativeSelect
							aria-label={`Where ${outcome} goes`}
							size="sm"
							value={target}
							disabled={!edit}
							onChange={(event) =>
								edit?.flow((current) =>
									goTo(current, node.id, outcome, event.target.value),
								)
							}
							className="min-w-0 flex-1"
						>
							<NativeSelectOption value={STOPS}>
								The run stops
							</NativeSelectOption>
							{targets.map((other) => (
								<NativeSelectOption key={other.id} value={other.id}>
									{nameOf(other)}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</div>
				);
			})}
			{onAdd && edit ? (
				<Button
					variant="ghost"
					size="sm"
					className="self-start"
					onClick={onAdd}
				>
					<PlusIcon data-icon="inline-start" />
					Add outcome
				</Button>
			) : null}
		</div>
	);
}

export function nodeWith<N extends FlowNode>(
	node: N,
	change: Partial<N>,
): FlowNode {
	return { ...node, ...change } as FlowNode;
}
