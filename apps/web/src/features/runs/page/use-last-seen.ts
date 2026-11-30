import { now } from "@nightshift/client";
import { useEffect, useState } from "react";

const KEY = (runId: string) => `nightshift:run-seen:${runId}`;

const NOTE_MS = 15_000;

function read(runId: string): number | null {
	try {
		const value = Number(localStorage.getItem(KEY(runId)));
		return Number.isFinite(value) && value > 0 ? value : null;
	} catch {
		return null;
	}
}

function write(runId: string, at: number) {
	try {
		localStorage.setItem(KEY(runId), String(at));
	} catch {}
}

export function useLastSeen(runId: string): number | null {
	const [seen] = useState(() =>
		typeof window === "undefined" ? null : read(runId),
	);
	useEffect(() => {
		const note = () => {
			if (document.visibilityState === "visible") write(runId, now());
		};
		note();
		const timer = window.setInterval(note, NOTE_MS);
		const hide = () => {
			if (document.visibilityState === "hidden") write(runId, now());
		};
		document.addEventListener("visibilitychange", hide);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", hide);
			write(runId, now());
		};
	}, [runId]);
	return seen;
}
