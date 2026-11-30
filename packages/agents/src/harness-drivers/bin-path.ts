import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { harnessNameSchema } from "@nightshift/flows";

import { harnessSetup } from "./facts";

function agentBinDirs(): string[] {
	const dirs = harnessNameSchema.options.flatMap((name) => {
		const setup = harnessSetup(name);
		return setup ? [setup.binDir] : [];
	});
	return [...new Set(dirs)];
}

export function putAgentBinsOnPath(
	env: Record<string, string | undefined> = process.env,
	home: string = env.HOME || homedir(),
): boolean {
	const path = (env.PATH ?? "").split(delimiter).filter(Boolean);
	const missing = agentBinDirs()
		.map((dir) => join(home, dir))
		.filter((dir) => !path.includes(dir) && existsSync(dir));
	if (missing.length === 0) return false;
	env.PATH = [...missing, ...path].join(delimiter);
	return true;
}
