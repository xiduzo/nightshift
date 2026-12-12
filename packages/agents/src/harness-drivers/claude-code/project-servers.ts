import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isRecord } from "@nightshift/flows";

async function jsonOf(path: string): Promise<unknown> {
	try {
		return JSON.parse(await readFile(path, "utf8"));
	} catch {
		return undefined;
	}
}

async function turnedOff(cwd: string, configDir: string): Promise<Set<string>> {
	const settings = await Promise.all(
		[
			join(configDir, "settings.json"),
			join(cwd, ".claude", "settings.json"),
			join(cwd, ".claude", "settings.local.json"),
		].map(jsonOf),
	);
	const off = new Set<string>();
	for (const file of settings) {
		const names = isRecord(file) ? file.disabledMcpjsonServers : undefined;
		if (!Array.isArray(names)) continue;
		for (const name of names) if (typeof name === "string") off.add(name);
	}
	return off;
}

export function claudeConfigDir(
	env: Readonly<Record<string, string | undefined>> = process.env,
): string {
	return env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
}

export async function projectMcpServers(
	cwd: string,
	configDir: string = claudeConfigDir(),
): Promise<Record<string, unknown>> {
	const file = await jsonOf(join(cwd, ".mcp.json"));
	const servers =
		isRecord(file) && isRecord(file.mcpServers) ? file.mcpServers : {};
	if (Object.keys(servers).length === 0) return {};
	const off = await turnedOff(cwd, configDir);
	return Object.fromEntries(
		Object.entries(servers).filter(
			([name, server]) => isRecord(server) && !off.has(name),
		),
	);
}
