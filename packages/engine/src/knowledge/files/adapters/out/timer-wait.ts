import type { Wait } from "../../application/ports";

export function timerWait(): Wait {
	return { wait: (ms) => Bun.sleep(ms) };
}
