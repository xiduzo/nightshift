export function noConnectionForNode(name: string): string {
	return `There is no connection named "${name}". Add it under Agents → Tools, or remove it from the node.`;
}

export function noConnectionToTest(name: string): string {
	return `There is no connection named "${name}".`;
}
