import { isRecord } from "@nightshift/flows";
import type { BRIDGED_MCP_SERVER_NAME as ADAPTER_BRIDGE_NAME } from "@tanstack/ai-acp";
import { firstLine, probe, resolveBin } from "../../doctor";
import type { AcpAgent } from "../acp";

const BRIDGED_MCP_SERVER_NAME: typeof ADAPTER_BRIDGE_NAME = "tanstack";

type Action = "allow" | "deny";

export type OpencodeRule = {
	action: string;
	resource: string;
	effect: Action;
};

const RENAMED: Record<string, string> = {
	bash: "shell",
	task: "subagent",
	write: "edit",
	patch: "edit",
};

export function opencodeRules(
	permission: Record<string, Action | Record<string, Action>>,
): OpencodeRule[] {
	const rules = Object.entries(permission).flatMap(([key, rule]) => {
		const action = RENAMED[key] ?? key;
		return typeof rule === "string"
			? [{ action, resource: "*", effect: rule }]
			: Object.entries(rule).map(([resource, effect]) => ({
					action,
					resource,
					effect,
				}));
	});
	return [...rules, { action: "execute", resource: "*", effect: "allow" }];
}

export function opencodeNestedToolCalls(
	content: unknown,
): { name: string; input: unknown; failed: boolean }[] {
	let value = content;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return [];
		}
	}
	const metadata = isRecord(value) ? value.metadata : undefined;
	const calls = isRecord(metadata) ? metadata.toolCalls : undefined;
	if (!Array.isArray(calls)) return [];
	const prefix = `${BRIDGED_MCP_SERVER_NAME}.`;
	return calls.flatMap((call) =>
		isRecord(call) &&
		typeof call.tool === "string" &&
		call.tool.startsWith(prefix)
			? [
					{
						name: call.tool.slice(prefix.length),
						input: call.input,
						failed: call.status !== "completed",
					},
				]
			: [],
	);
}

export const OPENCODE_ACP_AGENT: AcpAgent = {
	label: "OpenCode",
	args: () => ["acp"],
	model: "session",
	nestedToolCalls: opencodeNestedToolCalls,
};

export async function opencodeMajor(
	executable: string,
): Promise<number | undefined> {
	const path = await resolveBin(executable);
	if (!path) return undefined;
	try {
		const out = await probe([path, "--version"]);
		const major = firstLine(out.stdout)?.match(/(\d+)\.\d+/)?.[1];
		return major === undefined ? undefined : Number(major);
	} catch {
		return undefined;
	}
}
