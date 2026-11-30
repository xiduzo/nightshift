import type { FlowNode } from "@nightshift/flows";

type Entry = { node: string; scope: string };

export type MemoryRow<E extends Entry> = E & {
	inside?: string;
};

export function memoryOfNode<E extends Entry>(
	entries: readonly E[],
	node: Pick<FlowNode, "id" | "type" | "label">,
): MemoryRow<E>[] {
	if (node.type === "since-last-run") {
		return entries.filter((entry) => entry.node === node.id);
	}
	if (node.type !== "call") return [];
	const prefix = `${node.id}/`;
	const caller = node.label?.trim() || node.id;
	return entries
		.filter((entry) => entry.node.startsWith(prefix))
		.map((entry) => ({
			...entry,
			inside: [caller, ...entry.node.slice(prefix.length).split("/")].join(
				" › ",
			),
		}));
}
