import { Refusal } from "@nightshift/refusal";
import { SELF_PAIR, twinOnlineWords } from "./words";

export function refuseSelfPair(selfId: string, deviceId: string): void {
	if (deviceId === selfId) throw new Refusal("invalid", SELF_PAIR);
}

export type Twin = { id: string; name: string; online: boolean } | null;

export function twinMachine(
	home: boolean,
	machine: string | undefined,
): string | undefined {
	return home ? machine : undefined;
}

export function adoptedTwin<T extends { id: string }>(
	twin: T | null,
	selfId: string,
): T | null {
	return twin && twin.id !== selfId ? twin : null;
}

export function refuseOnlineTwin(twin: Twin, hostName: string): void {
	if (!twin?.online) return;
	throw new Refusal("conflict", twinOnlineWords(hostName, twin.name));
}
