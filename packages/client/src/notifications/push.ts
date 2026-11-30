import {
	gateKey,
	isGateKey,
	isWaitingKey,
} from "@nightshift/notifications/contract";

export {
	gateKey,
	PUSH_ACTION,
	PUSH_ANDROID_CHANNEL,
	PUSH_CATEGORY,
	type PushData,
	type PushMessageKind,
	type PushRoute,
	pushDataOf,
	routeOf,
	webPathOf,
	withdrawKeyOf,
} from "@nightshift/notifications/contract";

export type ShownNotification = { key: string | null; at: number };

const READ_MARGIN_MS = 30_000;

export type ReadGate = {
	runId: string;
	stepId: string;
	answerPending?: boolean;
};

export function staleGates<T extends ShownNotification>(
	shown: readonly T[],
	open: readonly ReadGate[],
	readAt: number,
): T[] {
	const waiting = new Set(
		open.filter((gate) => !gate.answerPending).map(gateKey),
	);
	return shown.filter(
		(item) =>
			item.at < readAt - READ_MARGIN_MS &&
			item.key !== null &&
			((isGateKey(item.key) && !waiting.has(item.key)) ||
				(isWaitingKey(item.key) && waiting.size === 0)),
	);
}
