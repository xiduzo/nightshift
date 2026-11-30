import type { PushData } from "@nightshift/client";
import { now } from "@nightshift/client";
import { useSyncExternalStore } from "react";
import type { InFrontPlace } from "./push-data";

export type Banner = { title: string; data: PushData; at: number };

let banner: Banner | null = null;
let place: InFrontPlace = { pathname: "/" };
const listeners = new Set<() => void>();

function emit() {
	for (const listener of listeners) listener();
}

export function inFrontPlace(): InFrontPlace {
	return place;
}

export function setInFrontPlace(next: InFrontPlace): void {
	place = next;
}

export function showBanner(next: Omit<Banner, "at">): void {
	banner = { ...next, at: now() };
	emit();
}

export function hideBanner(which?: Banner): void {
	if (which && banner !== which) return;
	banner = null;
	emit();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useBanner(): Banner | null {
	return useSyncExternalStore(subscribe, () => banner);
}
