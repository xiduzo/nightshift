import { afterEach, beforeEach } from "bun:test";
import { createSandbox, type Sandbox } from "./test-support";

export function sandboxPerTest(): Sandbox {
	let current: Sandbox | null = null;
	beforeEach(async () => {
		current = await createSandbox();
	});
	afterEach(async () => {
		await current?.cleanup();
		current = null;
	});
	return new Proxy({} as Sandbox, {
		get(_, name) {
			if (!current) throw new Error("No test runs: there is no sandbox.");
			return Reflect.get(current, name);
		},
	});
}
