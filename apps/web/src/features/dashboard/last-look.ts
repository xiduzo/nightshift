import { now } from "@nightshift/client";
import { useCallback, useEffect, useState } from "react";

const KEY = "nightshift:home-look";

type Shown = { id: string; key: string; flow: string };

type Look = {
	at: number;
	shown: Shown[];
	looked: Record<string, number>;
};

function read(): Look | null {
	try {
		const raw = window.localStorage.getItem(KEY);
		return raw ? (JSON.parse(raw) as Look) : null;
	} catch {
		return null;
	}
}

function write(look: Look) {
	try {
		window.localStorage.setItem(KEY, JSON.stringify(look));
	} catch {}
}

export function useLastLook(showing: Shown[] | undefined) {
	const [before] = useState(() =>
		typeof window === "undefined" ? null : read(),
	);
	const [looked, setLooked] = useState<Record<string, number>>(
		() => before?.looked ?? {},
	);

	useEffect(() => {
		if (!showing) return;
		const keep = () => {
			const ids = new Set(showing.map((signal) => signal.id));
			write({
				at: now(),
				shown: showing,
				looked: Object.fromEntries(
					Object.entries(looked).filter(([id]) => ids.has(id)),
				),
			});
		};
		window.addEventListener("pagehide", keep);
		return () => {
			window.removeEventListener("pagehide", keep);
			keep();
		};
	}, [showing, looked]);

	const look = useCallback(
		(id: string) => setLooked((ids) => ({ ...ids, [id]: now() })),
		[],
	);
	const again = useCallback(
		(id: string) => setLooked(({ [id]: _gone, ...ids }) => ids),
		[],
	);
	return { before, looked, look, again };
}
