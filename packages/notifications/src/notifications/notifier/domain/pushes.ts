import type { NoticeKind } from "./words";

export const LOST_AFTER_MS = 60_000;

export type TargetKind = "web" | "expo" | "desktop";

export const LOCAL_KINDS: ReadonlySet<TargetKind> = new Set(["desktop"]);

export type EventSwitches = {
	events: {
		gateOpened: boolean;
		runFinished: boolean;
		runFailed: boolean;
		deviceWait: boolean;
	};
};

export function wants(settings: EventSwitches, kind: NoticeKind): boolean {
	if (kind === "gate-opened") return settings.events.gateOpened;
	if (kind === "run-finished") return settings.events.runFinished;
	if (kind === "device-wait") return settings.events.deviceWait;
	if (kind === "schedule-missed") return settings.events.runFailed;
	if (kind === "flow-needs-a-look") return true;
	return settings.events.runFailed;
}

export function reachable<T extends { kind: TargetKind }>(
	targets: readonly T[],
	sends: boolean,
): T[] {
	return targets.filter((target) => sends || LOCAL_KINDS.has(target.kind));
}

export function heldTargets<T extends { kind: TargetKind }>(
	targets: readonly T[],
	holding: boolean,
): T[] {
	return holding ? targets.filter((t) => t.kind !== "desktop") : [];
}

export function pushStatus(
	held: number,
	sent: number,
): "held" | "sent" | "dropped" {
	return held > 0 ? "held" : sent > 0 ? "sent" : "dropped";
}

type Waiting = { personId: string; dueAt: number | null; createdAt: number };

export function duePushes<R extends Waiting>(
	held: readonly R[],
	sending: readonly R[],
	at: number,
	isActive: (personId: string) => boolean,
): R[] {
	const lost = sending.filter((row) => row.createdAt + LOST_AFTER_MS <= at);
	return [
		...held.filter(
			(row) =>
				(row.dueAt !== null && row.dueAt <= at) || !isActive(row.personId),
		),
		...lost,
	];
}

export function seenOnScreen(kind: NoticeKind, active: () => boolean): boolean {
	return (
		kind !== "gate-opened" &&
		kind !== "schedule-missed" &&
		kind !== "flow-needs-a-look" &&
		active()
	);
}

export function quietEnd<R extends { kind: NoticeKind }>(
	rows: readonly R[],
): { gates: R[]; stillWait: R[]; dropped: R[] } {
	const gates = rows.filter((row) => row.kind === "gate-opened");
	const stillWait = rows.filter(
		(row) =>
			row.kind === "device-wait" ||
			row.kind === "schedule-missed" ||
			row.kind === "flow-needs-a-look",
	);
	const dropped = rows.filter(
		(row) =>
			!(
				row.kind === "gate-opened" ||
				row.kind === "device-wait" ||
				row.kind === "schedule-missed" ||
				row.kind === "flow-needs-a-look"
			),
	);
	return { gates, stillWait, dropped };
}

export function sendingClaim(
	targetIds: string[],
	holding: boolean,
	at: number,
	holdMinutes: number,
): { status: "sending"; heldFor: string[]; dueAt?: number } {
	return {
		status: "sending",
		heldFor: targetIds,
		...(holding ? { dueAt: at + holdMinutes * 60_000 } : {}),
	};
}

export function pushedEntry(sentTo: string[], heldFor: string[], at: number) {
	return {
		sentTo,
		sentAt: sentTo.length > 0 ? at : null,
		heldFor,
		status: pushStatus(heldFor.length, sentTo.length),
	};
}

export function sentHeldEntry(
	row: { sentTo: string[]; sentAt: number | null },
	sent: string[],
	at: number,
) {
	const sentTo = [...row.sentTo, ...sent];
	return {
		status: sentTo.length > 0 ? ("sent" as const) : ("dropped" as const),
		sentTo,
		heldFor: [],
		sentAt: sent.length > 0 ? at : row.sentAt,
	};
}

export function quietEndEntry(sent: string[], at: number) {
	return {
		status: sent.length > 0 ? ("sent" as const) : ("dropped" as const),
		sentTo: sent,
		heldFor: [],
		sentAt: sent.length > 0 ? at : null,
	};
}

export function withdrawnEntry(row: { sentTo: string[] }, at: number) {
	return {
		status:
			row.sentTo.length > 0 ? ("withdrawn" as const) : ("dropped" as const),
		heldFor: [],
		withdrawnAt: at,
	};
}

export function heldTargetIds(
	gates: readonly { heldFor: string[] }[],
): string[] {
	return [...new Set(gates.flatMap((row) => row.heldFor))];
}

export function byPerson<R extends { personId: string }>(
	rows: readonly R[],
): Map<string, R[]> {
	const people = new Map<string, R[]>();
	for (const row of rows) {
		const list = people.get(row.personId) ?? [];
		list.push(row);
		people.set(row.personId, list);
	}
	return people;
}

export type PushChannel<T, M> = {
	send(target: T, message: M): Promise<"sent" | "gone">;
	withdraw(target: T, key: string): Promise<void>;
};

export type PushChannelsOf<T, M> = Partial<
	Record<TargetKind, PushChannel<T, M>>
>;

export async function sendToEach<T extends { id: string; kind: TargetKind }, M>(
	targets: readonly T[],
	message: M,
	channels: PushChannelsOf<T, M>,
	forget: (id: string) => Promise<void>,
	onError: (message: string, error: unknown) => void,
): Promise<string[]> {
	const sent = await Promise.all(
		targets.map(async (target): Promise<string | null> => {
			const channel = channels[target.kind];
			if (!channel) return null;
			try {
				if ((await channel.send(target, message)) === "sent") return target.id;
				await forget(target.id);
			} catch (error) {
				onError(`A ${target.kind} push did not go out.`, error);
			}
			return null;
		}),
	);
	return sent.filter((id) => id !== null);
}

export async function withdrawFromEach<T extends { kind: TargetKind }, M>(
	targets: readonly T[],
	key: string,
	channels: PushChannelsOf<T, M>,
	onError: (message: string, error: unknown) => void,
): Promise<void> {
	await Promise.all(
		targets.map(async (target) => {
			try {
				await channels[target.kind]?.withdraw(target, key);
			} catch (error) {
				onError(`A ${target.kind} withdraw did not go out.`, error);
			}
		}),
	);
}
