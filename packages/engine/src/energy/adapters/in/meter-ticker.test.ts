import { expect, test } from "bun:test";
import { createMeterTicker } from "./meter-ticker";

test("reads this computer on each tick until Night Shift stops", async () => {
	const asked: { rootPid: number; wattsPerCore: number }[] = [];
	const ticker = createMeterTicker({
		tickMs: 5,
		meter: async (request) => {
			asked.push(request);
		},
		wattsPerCore: () => 8,
	});
	const lifetime = new AbortController();
	ticker.start(lifetime.signal);
	await Bun.sleep(30);
	lifetime.abort();
	const seen = asked.length;
	await Bun.sleep(20);
	expect(seen).toBeGreaterThan(0);
	expect(asked).toHaveLength(seen);
	expect(asked[0]).toEqual({ rootPid: process.pid, wattsPerCore: 8 });
});
