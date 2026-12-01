import { Command } from "@langchain/langgraph";
import {
	blockersFirst,
	type CallEachNode,
	type ListItem,
	newlyBlocked,
	nextItem,
	unfinishedBlockers,
} from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";
import { itemBranchName } from "../../../contract";
import type {
	DerivedItem,
	DerivedStep,
	EnginePayloads,
	HandOffFailure,
	InputValues,
	ItemFacts,
	RunEndReason,
	RunState,
	Scope,
	StepOutcome,
	StepOutputs,
} from "../../../log";
import { itemStates } from "../../../read";
import {
	type NodeAction,
	STOP_AFTER_STEP_REASON,
	STOP_TIME_REASON,
	type StepContext,
	stopAtOf,
} from "../../context";
import {
	eachOutputs,
	itemLabel,
	renderBindings,
	resolveInputs,
	toItemFacts,
} from "../../data";
import { commitVisit, positionOf } from "../../position";
import {
	parkCommand,
	route,
	routeDone,
	type StepEnd,
	scopeOf,
} from "../../route";
import type { Loop } from "../../state";
import {
	abortEnd,
	beginStep,
	callStopped,
	entryOf,
	RESUME_RULES,
	readyDevice,
	resumePoint,
} from "../../step";

import {
	type BodyGraph,
	bodyGraph,
	bodyOutputs,
	failedEndReason,
	hasStoppedEdge,
	newOutputsSeen,
	type OutputsSeen,
	runBody,
	typedOutputs,
} from "./body";
import { readSource } from "./each-source";

export function callEachNode(node: CallEachNode, ctx: StepContext): NodeAction {
	let graph: BodyGraph | null = null;
	const seen = new Map<string, OutputsSeen>();
	const seenOf = (stepId: string): OutputsSeen => {
		let known = seen.get(stepId);
		if (!known) {
			known = newOutputsSeen();
			seen.set(stepId, known);
		}
		return known;
	};
	return async (state, config) => {
		const runId = ctx.run.id;
		const scope = scopeOf(config);
		const runState = await ctx.log.state(runId);
		const point = resumePoint(
			node,
			state,
			runState,
			scope,
			RESUME_RULES.callEach,
		);
		if (point.kind === "done") {
			return routeDone(ctx, state, node, point, config, {
				loops: { [node.id]: null },
			});
		}
		const begun = await beginStep(
			ctx,
			node,
			state,
			config,
			entryOf(point),
			runState,
		);
		if (begun.kind === "parked") return begun.command;
		const step = begun.step;
		const { stepId, visit, tctx } = step;
		const changed = () =>
			ctx.bus.publish(runId, { kind: "step-changed", stepId });

		let lastRead: ListItem[] = [];

		const current = async (): Promise<DerivedStep> => {
			const found = (await ctx.log.state(runId)).steps.get(stepId);
			if (!found) throw new Error(`Step not found: ${stepId}`);
			return found;
		};
		const endStep = async (
			outcome: StepOutcome,
			error: string | null,
			handOff?: HandOffFailure,
		): Promise<StepEnd> => {
			const derived = await current();
			const states = itemStates(derived);
			const waiting = lastRead
				.filter((item) => !item.done && !Object.hasOwn(states, item.id))
				.map((item) => ({
					id: item.id,
					blockers: unfinishedBlockers(item, lastRead, states),
				}));
			const outputs = eachOutputs({
				items: derived.items,
				visit,
				outcome,
				waiting,
			});
			return step.end(outcome, outputs, error, { handOffFailed: handOff });
		};
		const finish = async (
			outcome: StepOutcome,
			error: string | null,
			handOff?: HandOffFailure,
		) => {
			const end = await endStep(outcome, error, handOff);
			return route(ctx, state, node, end, config, {
				loops: { [node.id]: null },
			});
		};
		const ready = await readyDevice(ctx, node, step);
		if (ready?.kind === "end") {
			return finish("error", ready.error, ready.handOffFailed);
		}
		if (ready?.kind === "offline") {
			return finish(
				"error",
				`${ready.name} is offline. Resume the run when it is back.`,
			);
		}
		const parkStopped = async (stop: Stop) => {
			const end = await endStep("stopped", null);
			return parkCommand({
				node,
				status: "stopped",
				...stop,
				step: end,
				atStopTime: stop.endReason === "stop_time",
				update: {
					loops: { [node.id]: null },
					nodes: { [node.id]: end.outputs },
					...commitVisit(node, visit),
				},
			});
		};
		const wrapUp = async () =>
			route(ctx, state, node, await endStep("stopped", null), config, {
				loops: { [node.id]: null },
				wrappingUp: true,
			});
		const wrapsUp = hasStoppedEdge(ctx.flow, node);
		const cut = () => {
			const ended = abortEnd(ctx, node, step.signal, {});
			return finish(ended.outcome, ended.error);
		};
		const endItem = async (
			itemId: string,
			itemState: EnginePayloads["ItemEnded"]["state"],
			reason: string | null,
			outputs: StepOutputs,
		) => {
			await ctx.log.append({
				type: "ItemEnded",
				runId,
				stepId,
				payload: { itemId, state: itemState, reason, outputs },
			});
			step.record(null, { type: "item-end", itemId, state: itemState, reason });
			changed();
		};
		const next = (index: number) => {
			step.leaveOpen();
			const cursor: Loop = { index };
			return new Command({
				update: {
					loops: { [node.id]: cursor },
					...commitVisit(node, visit),
					pending: { [node.id]: null },
				},
				goto: node.id,
			});
		};

		const called = ctx.flows[node.flow];
		if (!called) {
			return finish(
				"error",
				`The flow "${node.flow}" is not in the run's snapshot.`,
			);
		}
		const { each } = node;
		const as = each.as ?? "item";
		const haltOn = each.haltOn ?? ["halt"];
		const perItem =
			(each.branch ?? "per-item") === "per-item" && !runState.runFolder;
		const worktree = step.worktree;

		let element: Element;
		const open = step.existing?.items.findLast(
			(i): i is StartedItem => i.open && i.index !== null && i.inputs !== null,
		);
		if (open) {
			element = {
				facts: open.facts,
				index: open.index,
				branch: open.branch,
				baseBranch: open.baseBranch,
				inputs: open.inputs,
			};
		} else {
			const behind =
				step.opened === "new"
					? null
					: positionOf(state, runState, scope).cursorBehind(node);
			if (behind !== null) return next(behind);
			if (ctx.signal().aborted) return parkStopped(PERSON_STOP);
			const stop = stopBeforeNext(
				ctx,
				stopAtOf(state, config),
				await ctx.log.state(runId),
			);
			if (stop?.endReason === "stop_time" && wrapsUp) return wrapUp();
			if (stop) return parkStopped(stop);

			let items: ListItem[];
			try {
				items = await readSource(ctx, node, tctx, step);
			} catch (error) {
				if (callStopped(step.signal)) return cut();
				if (ctx.signal().aborted) return parkStopped(PERSON_STOP);
				return finish("error", messageOf(error));
			}
			const ordered = blockersFirst(items);
			if (!ordered.ok) {
				const names = ordered.cycle.map((id) => itemLabel({ id }));
				return finish(
					"error",
					`The "blocked by" links of the items make a cycle: ${names.join(" → ")}.`,
				);
			}
			lastRead = ordered.items;
			let derived = await current();
			let states = itemStates(derived);
			const openCount = ordered.items.filter(
				(item) => !item.done && !Object.hasOwn(states, item.id),
			).length;
			await ctx.log.append({
				type: "ItemsRead",
				runId,
				stepId,
				payload: { count: items.length, open: openCount },
			});
			step.record(null, {
				type: "items-read",
				count: items.length,
				open: openCount,
			});

			const blocked = newlyBlocked(ordered.items, states);
			for (const { item, blocker } of blocked) {
				const reason = `blocked by ${itemLabel({ id: blocker })}`;
				await ctx.log.append({
					type: "ItemBlocked",
					runId,
					stepId,
					payload: { item: toItemFacts(item), blocker, reason },
				});
				step.record(null, {
					type: "item-end",
					itemId: item.id,
					state: "blocked",
					reason,
				});
			}
			if (blocked.length > 0) {
				changed();
				derived = await current();
				states = itemStates(derived);
			}

			const started = derived.items.filter((i) => i.index !== null).length;
			if (each.maxItems !== undefined && started >= each.maxItems) {
				return finish("done", null);
			}
			const picked = nextItem(ordered.items, states);
			if (picked.kind !== "item") return finish("done", null);

			const facts = toItemFacts(picked.item);
			let inputs: InputValues;
			try {
				inputs = resolveInputs(
					called.inputs ?? [],
					{ ...renderBindings(node.inputs, tctx), [as]: facts.value },
					{ what: `The flow "${node.flow}"`, jsonText: "lenient" },
				);
			} catch (error) {
				return finish("error", messageOf(error));
			}
			const index = started + 1;
			let branch: string | null = null;
			let baseBranch: string | null = null;
			let failure: string | null = null;
			if (perItem) {
				try {
					const made = await step.device.itemBranch({
						cwd: worktree,
						name: itemBranchName(runId.slice(0, 8), facts),
						base:
							derived.items.findLast((i) => i.state === "done" && i.branch)
								?.branch ??
							derived.items.find((i) => i.index !== null)?.baseBranch ??
							null,
						fallback: tctx.run.branch,
					});
					baseBranch = made.base;
					branch = made.branch;
				} catch (error) {
					failure = messageOf(error);
				}
			}
			await ctx.log.append({
				type: "ItemStarted",
				runId,
				stepId,
				payload: { item: facts, index, branch, baseBranch, inputs },
			});
			step.record(null, {
				type: "item-start",
				itemId: facts.id,
				title: facts.title,
				branch,
				baseBranch,
			});
			changed();
			element = { facts, index, branch, baseBranch, inputs };
			if (failure !== null) {
				await endItem(facts.id, "failed", failure, {});
				return next(element.index);
			}
		}

		const body = {
			called,
			flowName: node.flow,
			inputs: element.inputs,
			scope: { parentStepId: stepId, itemId: element.facts.id } as Scope,
			run: {
				branch: element.branch ?? tctx.run.branch,
				base_branch: element.baseBranch ?? "",
				index: String(element.index - 1),
				due_at: tctx.run.due_at,
			},
		};
		graph ??= bodyGraph(ctx, node, called);
		const ended = await runBody({
			graph,
			config,
			stopAt: stopAtOf(state, config),
			signal: step.signal,
			...body,
		});
		switch (ended.kind) {
			case "cut":
				return cut();
			case "paused":
				step.leaveOpen();
				throw ended.interrupt;
			case "stopped": {
				if (ended.atStopTime && wrapsUp) {
					const outputs = await bodyOutputs(ctx, body);
					await endItem(
						element.facts.id,
						"failed",
						"Not finished before the stop time.",
						outputs,
					);
					return wrapUp();
				}
				await endStep("stopped", null);
				throw ended.interrupt;
			}
			case "aborted":
				await endStep("error", ended.reason);
				throw ended.interrupt;
			case "failed": {
				const outputs = await bodyOutputs(ctx, body);
				await endItem(element.facts.id, "failed", ended.reason, outputs);
				return next(element.index);
			}
			case "finished": {
				let outputs = await bodyOutputs(ctx, body, ended);
				if (ended.result === "failed") {
					await endItem(
						element.facts.id,
						"failed",
						failedEndReason(ended),
						outputs,
					);
					return next(element.index);
				}
				const typed = await typedOutputs(
					ctx,
					step,
					body,
					outputs,
					seenOf(stepId),
				);
				if (typed.kind === "broken") {
					await endItem(element.facts.id, "failed", typed.error, outputs);
					return next(element.index);
				}
				outputs = typed.outputs;
				if (haltOn.includes(ended.outcome)) {
					await endItem(
						element.facts.id,
						"halted",
						`Ended at node "${ended.node.id}" with "${ended.outcome}".`,
						outputs,
					);
					return finish("halted", null);
				}
				await endItem(element.facts.id, "done", null, outputs);
				return next(element.index);
			}
		}
	};
}

type Element = {
	facts: ItemFacts;
	index: number;
	branch: string | null;
	baseBranch: string | null;
	inputs: InputValues;
};

type Stop = { reason: string | null; endReason: RunEndReason };

const PERSON_STOP: Stop = { reason: null, endReason: "stopped_by_person" };

function stopBeforeNext(
	ctx: StepContext,
	stopAt: number | null,
	runState: RunState,
): Stop | null {
	if (runState.stopAfterStep) {
		return { reason: STOP_AFTER_STEP_REASON, endReason: "stopped_by_person" };
	}
	if (stopAt !== null && ctx.now() >= stopAt) {
		return { reason: STOP_TIME_REASON, endReason: "stop_time" };
	}
	return null;
}

type StartedItem = DerivedItem & { index: number; inputs: InputValues };
