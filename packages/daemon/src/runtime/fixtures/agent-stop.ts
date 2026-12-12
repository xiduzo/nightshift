import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { claudeCodeHarness, killAgentProcesses } from "@nightshift/agents";
import { fakeBin } from "@nightshift/agents/testing";
import {
	exitAfterAgents,
	killAgentsAtExit,
	stopWithAgents,
} from "../agent-exit";
import { guardProcess } from "../process-guard";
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
killAgentsAtExit();
stopOnSignals(stopWithAgents(stopSlots), killAgentProcesses);
while (!(await Bun.file(log).exists())) await Bun.sleep(20);
console.log("ready");

const leave = process.env.LEAVE;
if (leave === "exception") {
	guardProcess({ exitOnUncaughtException: true });
	setTimeout(() => {
		throw new Error("boom");
	}, 50);
}
if (leave === "lost-lease") {
	setInterval(() => writeFileSync(join(dir, "went-on"), ""), 1);
	exitAfterAgents(3);
}
if (leave === "exit") process.exit(7);
