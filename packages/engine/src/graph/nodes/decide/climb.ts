import {
	type CascadeNode,
	cascadeOf,
	isPersonTier,
	NODE_TYPE_LABEL,
	type PersonTier,
	tierNode,
} from "@nightshift/flows";
import { type Climb, climbAt } from "../../cascade";
import type { NodeAction, StepContext } from "../../context";
import { type GateAsk, gateChooser } from "./choosers/person";

export type TierOf<N extends CascadeNode> = Exclude<
	NonNullable<N["cascade"]>[number],
	PersonTier
>;

export type ClimbParts<N extends CascadeNode> = {
	person(climb: Climb<PersonTier>): GateAsk;
	attempt(node: N, climb: Climb<TierOf<N>>): NodeAction;
};

export function climbing<N extends CascadeNode>(
	root: N,
	ctx: StepContext,
	parts: ClimbParts<N>,
): NodeAction {
	return (state, config) => {
		const at = climbAt(state, root);
		const tier = cascadeOf(root)?.[at.tier];
		const own = tierNode(root, at.tier);
		if (tier !== undefined && isPersonTier(tier)) {
			const climb = { root, at, tier };
			return gateChooser(root, ctx, { ...parts.person(climb), climb })(
				state,
				config,
			);
		}
		if (tier === undefined || own === null) {
			throw new Error(
				`${NODE_TYPE_LABEL[root.type]} node "${root.id}" has no tier ${at.tier + 1} in its cascade.`,
			);
		}
		return parts.attempt(own, { root, at, tier: tier as TierOf<N> })(
			state,
			config,
		);
	};
}
