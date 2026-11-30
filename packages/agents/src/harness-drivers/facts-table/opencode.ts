import { HARNESS_CATALOG } from "@nightshift/flows";

import type { HarnessFacts } from "../harness-record";

export const OPENCODE_FACTS: HarnessFacts = {
	...HARNESS_CATALOG.opencode,
	pkg: "@tanstack/ai-opencode",
	bin: "opencode",
	listing: ["models"],
	takeOver: (id) => `opencode --session ${id}`,
	skillDirs: [
		".config/opencode/skills",
		".config/opencode/skill",
		".claude/skills",
		".agents/skills",
	],
};
