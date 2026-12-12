import { join } from "node:path";
import { claudeCodeHarness, killAgentProcesses } from "@nightshift/agents";
import { fakeBin } from "@nightshift/agents/testing";
import { stopWithAgents } from "../agent-exit";
import { lastingStop, stopOnSignals } from "../signals";

const dir = process.env.DIR ?? "";
const log = join(dir, "processes.jsonl");
const harness = claudeCodeHarness({
	claudeExecutable: await fakeBin(dir, "claude", "fake-claude", {
		FAKE_PROCESS_LOG: log,
		FAKE_PROCESS_HANGS: "1",
		...(process.env.REPO
			? { FAKE_PROCESS_GIT_COMMIT: process.env.REPO }
			: { FAKE_PROCESS_IGNORES_TERM: "1", FAKE_PROCESS_CHILD: "own" }),
	}),
});
const session = harness
	.run({
		cwd: dir,
		prompt: "Do the thing",
		model: "fake/model",
		permissionMode: "auto",
		signal: new AbortController().signal,
	})
	[Symbol.asyncIterator]();
void (async () => {
	while (!(await session.next()).done);
})();

const hang = process.env.HANG === "1";
const stopSlots = lastingStop(async () => {
	if (hang) await new Promise(() => {});
});
stopOnSignals(stopWithAgents(stopSlots), killAgentProcesses);
while (!(await Bun.file(log).exists())) await Bun.sleep(20);
console.log("ready");
