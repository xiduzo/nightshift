import { existsSync } from "node:fs";
import { join } from "node:path";
import { putAgentBinsOnPath } from "@nightshift/agents";
import { findProgram } from "@nightshift/agents/types";

import type { Programs } from "../../application/ports";

export function nodePrograms(input: {
	home: string;
	env: Record<string, string | undefined>;
	which?: (program: string) => string | null;
}): Programs {
	const which = input.which ?? findProgram;
	return {
		where: (program) => which(program),
		found: (bin) => {
			if (!bin.includes("/")) return which(bin);
			const path = bin.startsWith("~/") ? join(input.home, bin.slice(2)) : bin;
			return existsSync(path) ? path : null;
		},
		putBinsOnPath: () => putAgentBinsOnPath(input.env, input.home),
		pathInHome: (...parts) => join(input.home, ...parts),
	};
}
