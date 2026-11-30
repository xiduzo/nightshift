import {
	type Flow,
	type FlowNode,
	type ProfileRef,
	profileOf,
	runsAs,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { AddressCheck, PlacedOn, PlanRules } from "./plan-shapes";

function addressOf(
	node: FlowNode,
): { check: AddressCheck; ref: ProfileRef } | null {
	if (node.type !== "decision" && node.type !== "value") return null;
	if (node.by !== "model" || node.address === undefined) return null;
	const ref = profileOf(node);
	if (ref === undefined || node.decider === undefined) return null;
	return { check: { decider: node.decider, address: node.address }, ref };
}

export async function checkAddresses<D>(
	flows: readonly Flow[],
	owners: ReadonlyMap<string, PlacedOn<D> | null>,
	labelOf: (ref: ProfileRef) => string | null,
	rules: Pick<PlanRules<D, unknown>, "addressesOn" | "addressKey">,
): Promise<void> {
	const { addressKey } = rules;
	type Use = { check: AddressCheck; label: string | null; nodeIds: string[] };
	const asked = new Map<PlacedOn<D>, Map<string, Use>>();
	for (const node of flows.flatMap((flow) => flow.nodes.flatMap(runsAs))) {
		const found = addressOf(node);
		if (!found) continue;
		const at = owners.get(found.ref.device);
		if (!at || at.offline || at.offered) continue;
		const uses = asked.get(at) ?? new Map<string, Use>();
		const label = labelOf(found.ref);
		const key = `${addressKey(found.check)}\u0000${label}`;
		const use = uses.get(key) ?? { check: found.check, label, nodeIds: [] };
		if (!use.nodeIds.includes(node.id)) use.nodeIds.push(node.id);
		uses.set(key, use);
		asked.set(at, uses);
	}
	const problems: string[] = [];
	for (const [at, uses] of asked) {
		const checks = [...uses.values()].map((use) => use.check);
		const answers = await rules
			.addressesOn(at.device, checks)
			.then((has) => has ?? {})
			.catch(() => ({}) as Record<string, string | null>);
		for (const use of uses.values()) {
			const why = answers[addressKey(use.check)];
			if (why === undefined || why === null) continue;
			const where = at.thisDevice ? "" : ` on ${at.name}`;
			const profile =
				use.label === null
					? `A profile${where}`
					: `The profile ${use.label}${where}`;
			problems.push(
				`${profile} uses the address ${use.check.address.baseUrl} (${use.nodeIds.join(", ")}). ${why}`,
			);
		}
	}
	if (problems.length > 0) throw new Refusal("conflict", problems.join(" "));
}
