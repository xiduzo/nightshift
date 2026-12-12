import { type MoonPhase, moonPhase, moonSettle } from "@nightshift/client";
import { useSyncExternalStore } from "react";

const CHECK_MS = 60 * 60 * 1000;

function prefersStill(): boolean {
	return (
		window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
	);
}

const listeners = new Set<() => void>();
const first = moonPhase();
let shown: MoonPhase = first;
let started = false;

function show(phase: MoonPhase) {
	if (phase === shown) return;
	shown = phase;
	for (const listener of listeners) listener();
}

function start() {
	started = true;
	setInterval(() => show(moonPhase()), CHECK_MS);
	if (prefersStill()) return;
	for (const frame of moonSettle(moonPhase())) {
		new Image().src = moonIcon(frame.phase);
		setTimeout(() => show(frame.phase), frame.at);
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	if (!started) start();
	return () => listeners.delete(listener);
}

export function useMoonPhase(): MoonPhase {
	return useSyncExternalStore(
		subscribe,
		() => shown,
		() => first,
	);
}

export function moonIcon(phase: MoonPhase, waiting = false): string {
	return `/moon/${phase}${waiting ? "-waiting" : ""}.svg`;
}
