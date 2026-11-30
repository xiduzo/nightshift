import type { ProfileRef } from "../../nodes";
import type { FlowNode } from "../schema";
import { tierUsers } from "./cascade";

export function profileOf(node: FlowNode): ProfileRef | undefined {
	if (node.type === "agent") return node.profile;
	if (node.type === "decision" || node.type === "value") {
		return node.by === "model" ? node.profile : undefined;
	}
	return undefined;
}

export function nodeProfiles(node: FlowNode): ProfileRef[] {
	const own = profileOf(node);
	if (own !== undefined) return [own];
	return tierUsers(node).flatMap(({ node: tier }) => {
		const profile = profileOf(tier);
		return profile === undefined ? [] : [profile];
	});
}
