import { inMemoryWait } from "./in-memory-wait";
import { timerWait } from "./timer-wait";
import { waitContract } from "./wait.contract";

waitContract("in memory", async () => ({
	wait: inMemoryWait(),
	close: async () => {},
}));

waitContract("over the timer", async () => ({
	wait: timerWait(),
	close: async () => {},
}));
