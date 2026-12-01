import {
	Command,
	END,
	type ExtractStateType,
	type ExtractUpdateType,
	type LangGraphRunnableConfig,
	START,
	StateGraph,
} from "@langchain/langgraph";
import { type Flow, initialVariables, standsIn } from "@nightshift/flows";
import { dataProblem } from "@nightshift/flows/json-schema";
import { keptNames } from "../../variables";
import {
	keptFlowOf,
	type NodeAction,
	type StepContext,
	templateContext,
} from "../context";
import {
	askNodeId,
	parkCommand,
	parkNode,
	parkNodeId,
	scopeOf,
	waitNodeId,
} from "../route";
import { RunState } from "../state";
import { CallCut, callStopped, waitNode } from "../step";
import { withStandIn } from "./stand-in";

type RunGraphState = ExtractStateType<typeof RunState>;

export function compileFlow(flow: Flow, ctx: StepContext) {
	const nodeIds = flow.nodes.map((n) => n.id);
	const ends = [...nodeIds, END];
	const graph = new StateGraph<
		typeof RunState,
		RunGraphState,
		ExtractUpdateType<typeof RunState, RunGraphState>,
		string
	>(RunState);

	for (const node of flow.nodes) {
		const kind = ctx.kindOf(node);
		const park = parkNodeId(node.id);
		const own = [park];
		const cut = (action: NodeAction) => parksNoCut(ctx, park, action);
		for (const aux of kind.aux(node)) {
			switch (aux.kind) {
				case "wait": {
					const wait = waitNodeId(node.id);
					own.push(wait);
					graph.addNode(wait, cut(waitNode(node.id, ctx)), {
						ends: [node.id, wait],
					});
					break;
				}
				case "ask": {
					const ask = askNodeId(node.id);
					own.push(ask);
					graph.addNode(ask, cut(aux.make(node, ctx)), {
						ends: [...ends, park, node.id, ask],
					});
					break;
				}
			}
		}
		const made = kind.make(node, ctx);
		graph.addNode(
			node.id,
			ctx.callPath.length === 0 && standsIn(node)
				? withStandIn(node, ctx, made)
				: cut(made),
			{ ends: [...ends, ...own] },
		);
		graph.addNode(park, parkNode(node, ctx), { ends: [node.id, park] });
	}
	if ((flow.variables ?? []).length > 0) {
		graph.addNode(VARIABLES_NODE, variablesNode(flow, ctx), {
			ends: [flow.start, parkNodeId(flow.start)],
		});
		graph.addEdge(START, VARIABLES_NODE);
	} else {
		graph.addEdge(START, flow.start);
	}
	return graph;
}

function parksNoCut(
	ctx: StepContext,
	park: string,
	action: NodeAction,
): NodeAction {
	if (ctx.callPath.length === 0) return action;
	return async (state, config) => {
		const command = await action(state, config);
		if (callStopped(ctx.signal()) && [command.goto].flat().includes(park)) {
			throw new CallCut();
		}
		return command;
	};
}

export const VARIABLES_NODE = "vars__init";

function variablesNode(flow: Flow, ctx: StepContext) {
	return async (
		state: Parameters<typeof templateContext>[1],
		config: LangGraphRunnableConfig,
	): Promise<Command> => {
		const scope = scopeOf(config);
		const kept = keptFlowOf(ctx, scope);
		const result = initialVariables(
			flow,
			templateContext(ctx, state, config),
			dataProblem,
			kept && keptNames(flow).size > 0 ? await ctx.keptValues(kept) : {},
		);
		const start = flow.nodes.find((node) => node.id === flow.start);
		if (!result.ok) {
			if (!start) throw new Error(result.error);
			return parkCommand({
				node: start,
				status: "failed",
				reason: result.error,
				endReason: "_OTHER",
				step: null,
			});
		}
		await ctx.log.append({
			type: "VariablesSet",
			runId: ctx.run.id,
			payload: {
				values: result.values,
				scope,
				...(result.kept.length > 0 ? { kept: result.kept } : {}),
			},
		});
		return new Command({
			update: { vars: result.values },
			goto: flow.start,
		});
	};
}
