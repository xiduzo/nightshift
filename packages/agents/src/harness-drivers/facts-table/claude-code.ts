import { HARNESS_CATALOG } from "@nightshift/flows";

import type { HarnessFacts } from "../harness-record";

export const CLAUDE_CODE_FACTS: HarnessFacts = {
	...HARNESS_CATALOG["claude-code"],
	pkg: "@tanstack/ai-claude-code",
	bin: "claude",
	listing: null,
	takeOver: (id) => `claude --resume ${id}`,
	skillDirs: [".claude/skills"],
	limitsTurns: true,
	continuesOrFails: true,
	setup: {
		vendor: "Anthropic",
		installScript: "https://claude.ai/install.sh",
		installShell: "bash",
		installEnv: {},
		binDir: ".local/bin",
		signIn: ["auth", "login"],
		signInHosts: ["claude.ai", "claude.com", "anthropic.com"],
		signInIo: "pipes",
	},
};
