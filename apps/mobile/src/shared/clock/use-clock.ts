import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { createTicker, type Ticker } from "./ticker";

const tickers = new Map<number, Ticker>();

function tickerOf(everyMs: number): Ticker {
	let ticker = tickers.get(everyMs);
	if (!ticker) {
		if (tickers.size === 0) {
			AppState.addEventListener("change", (state) => {
				if (state !== "active") return;
				for (const each of tickers.values()) each.tick();
			});
		}
		ticker = createTicker(everyMs);
		tickers.set(everyMs, ticker);
	}
	return ticker;
}

export function useClock(everyMs = 30_000): number {
	const ticker = tickerOf(everyMs);
	return useSyncExternalStore(ticker.subscribe, ticker.now);
}
