import type { DecisionNode } from "@nightshift/flows";

export function lockScreenHint(
	node: Pick<DecisionNode, "lockScreen" | "options">,
): string {
	if (node.lockScreen !== true) {
		return "The notification opens the app. The app checks that it is you before it sends your answer.";
	}
	const [first, second] = node.options;
	if (node.options.length !== 2 || !first || !second) {
		return "This works only with exactly two options. Give this Gate two options, or turn this off.";
	}
	return `Your phone shows Approve and Reject on the notification. Approve picks "${first.name}" and Reject picks "${second.name}". Use this only when a quick answer is safe.`;
}
