import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { SandboxPolicy } from "@tanstack/ai-sandbox";
import type {
	AgentHarness,
	AgentSessionInput,
	PermissionMode,
} from "../../port";
import { shellQuoteAlways } from "../../port";
import type { HarnessProfile, SdkSignals } from "../../session";
import {
	type AdapterSetup,
	type HarnessSpec,
	harnessSession,
	readOnlyInput,
} from "../../session";
import { harnessFacts } from "../facts";

export type GrokBuildHarnessOptions = {
	grokExecutable?: string;
	env?: Record<string, string>;
	abortGraceMs?: number;
};

export function grokPolicy(mode: PermissionMode): SandboxPolicy | undefined {
	switch (mode) {
		case "bypassPermissions":
		case "auto":
			return undefined;
		case "acceptEdits":
			return { default: "deny", capabilities: { fileWrite: "allow" } };
		default:
			return { default: "deny", capabilities: { fileWrite: "deny" } };
	}
}

export function observeGrokEvent(
	signals: SdkSignals,
	raw: unknown,
): SdkSignals {
	const event = raw as { type?: unknown; data?: unknown; message?: unknown };
	if (event?.type === "text" && typeof event.data === "string") {
		return { ...signals, resultText: (signals.resultText ?? "") + event.data };
	}
	if (event?.type === "error" && typeof event.message === "string") {
		return { ...signals, resultError: event.message };
	}
	return signals;
}

export const GROK_BUILD_PROFILE: HarnessProfile = {
	label: "Grok Build",
	sessionEvent: "grok-build.session-id",
	createObserver: () => observeGrokEvent,
};

export const GROK_BUILD_SPEC: HarnessSpec = {
	profile: GROK_BUILD_PROFILE,
	report: "text",
	mcpAsSkills: true,
	resumeIsSilent: true,
};

async function exists(path: string): Promise<boolean> {
	return stat(path).then(
		() => true,
		() => false,
	);
}

async function grokBuildAdapter(
	input: AgentSessionInput,
	options: GrokBuildHarnessOptions,
): Promise<AdapterSetup> {
	const { grokBuildText } = await import("@tanstack/ai-grok-build");
	const grokDir = join(input.cwd, ".grok");
	const hadGrokDir = await exists(grokDir);
	const policy = grokPolicy(input.permissionMode);
	const adapter = grokBuildText(input.model, {
		grokExecutable: shellQuoteAlways(options.grokExecutable ?? "grok"),
		protocol: "streaming-json",
		authMode: "host",
		emitDiff: false,
		...(options.env ? { env: options.env } : {}),
	});
	return {
		adapter,
		...(policy ? { policy } : {}),
		cleanup: async () => {
			if (!hadGrokDir) await rm(grokDir, { recursive: true, force: true });
		},
	};
}

export function grokBuildHarness(
	options: GrokBuildHarnessOptions = {},
): AgentHarness {
	return {
		name: "grok-build",
		...harnessFacts("grok-build"),
		run: (raw) => {
			const input = readOnlyInput(raw);
			return harnessSession({
				input,
				spec: GROK_BUILD_SPEC,
				adapter: () => grokBuildAdapter(input, options),
				...(options.abortGraceMs !== undefined
					? { abortGraceMs: options.abortGraceMs }
					: {}),
			});
		},
	};
}
