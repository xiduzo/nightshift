import type { HarnessCatalogEntry } from "@nightshift/flows";

import type { CliCheck } from "../doctor";

export type HarnessFacts = HarnessCatalogEntry & {
	pkg: string;
	bin: string;
	listing: readonly string[] | null;
	takeOver: ((quotedSessionId: string) => string) | null;
	skillDirs: readonly string[];
	limitsTurns?: true;
	continuesOrFails?: true;
	setup?: HarnessSetup;
};

export type HarnessSetup = {
	vendor: string;
	installScript: `https://${string}`;
	installShell: "bash" | "sh";
	installEnv: Readonly<Record<string, string>>;
	binDir: string;
	signIn: readonly string[];
	signInHosts: readonly string[];
	signInIo: "pipes" | "terminal";
};

export type HarnessAdapter = HarnessFacts & {
	models: readonly string[];
	parseListing?: (out: { stdout: string; stderr: string }) => string[];
	check?: (bin: string) => Promise<CliCheck>;
};
