import { appendFileSync } from "node:fs";
import { fakeProcess } from "./fake-process";

const argv = process.argv.slice(2);
if (process.env.FAKE_GROK_LOG) {
	appendFileSync(process.env.FAKE_GROK_LOG, `${JSON.stringify({ argv })}\n`);
}
await fakeProcess();
const print = (event: Record<string, unknown>) =>
	process.stdout.write(`${JSON.stringify(event)}\n`);

if (process.env.FAKE_GROK_ERROR) {
	print({ type: "error", message: process.env.FAKE_GROK_ERROR });
	process.exit(1);
}
print({ type: "thought", data: "Reading the tests." });
print({ type: "text", data: "The tests pass.\n" });
print({
	type: "text",
	data: 'NIGHTSHIFT-REPORT: {"outcome":"pass","summary":"The tests pass."}',
});
print({ type: "end", stopReason: "end_turn", sessionId: "grok-session-1" });
