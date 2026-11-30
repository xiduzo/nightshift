export function nodeLadderLabel(node: {
	nodeId: string;
	via?: string | undefined;
}): string {
	return [...(node.via ? node.via.split("/") : []), node.nodeId].join(" / ");
}
