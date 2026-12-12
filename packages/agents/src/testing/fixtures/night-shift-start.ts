import { join } from "node:path";
import { claudeCodeHarness } from "../../harness-drivers/claude-code";
import { recordAgentProcesses } from "../../session";
import { fakeBin } from "./bin";

const dir = process.env.DIR ?? "";
const session = process.env.SESSION;
await recordAgentProcesses(join(dir, "agent-processes.json"));

if (session) {
	const log = join(dir, "processes.jsonl");
	const harness = claudeCodeHarness({
		claudeExecutable: await fakeBin(dir, "claude", "fake-claude", {
			FAKE_PROCESS_LOG: log,
			...(session === "works" ? { FAKE_PROCESS_HANGS: "1" } : {}),
			...(session === "hangs"
				? {
						FAKE_PROCESS_IGNORES_TERM: "1",
						FAKE_PROCESS_CHILD: "own",
						FAKE_PROCESS_HANGS: "1",
					}
				: {}),
		}),
	});
	const events = harness
		.run({
			cwd: dir,
			prompt: "Do the thing",
			model: "fake/model",
			permissionMode: "auto",
			signal: new AbortController().signal,
		})
		[Symbol.asyncIterator]();
	const ended = (async () => {
		while (!(await events.next()).done);
	})();
	if (session === "hangs" || session === "works") {
		while (!(await Bun.file(log).exists())) await Bun.sleep(20);
	} else {
		await ended;
		await Bun.sleep(50);
	}
}
console.log("ready");
