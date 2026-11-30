import { expect, test } from "bun:test";
import { join } from "node:path";

test("importing the package loads no adapter until a session needs it", async () => {
	const root = join(import.meta.dir, "index.ts");
	const proc = Bun.spawn(
		[
			process.execPath,
			"-e",
			`await import(${JSON.stringify(root)});
			console.log(JSON.stringify(Object.keys(require.cache)));`,
		],
		{ stdout: "pipe", stderr: "inherit" },
	);
	const [out, code] = await Promise.all([
		new Response(proc.stdout).text(),
		proc.exited,
	]);
	expect(code).toBe(0);
	const loaded = (JSON.parse(out) as string[]).join("\n");
	for (const pkg of [
		"@tanstack/ai-claude-code",
		"@tanstack/ai-codex",
		"@tanstack/ai-opencode",
		"@tanstack/ai-grok-build",
		"@tanstack/ai-acp",
		"@agentclientprotocol/sdk",
		"@tanstack/ai-openrouter",
		"@tanstack/ai-openai",
		"@tanstack/ai-typesafe",
		"@tanstack/ai-ollaya",
		"@modelcontextprotocol/client",
	]) {
		expect(loaded).not.toContain(`/node_modules/${pkg}/`);
	}
});
