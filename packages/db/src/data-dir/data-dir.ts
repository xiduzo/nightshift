import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DATABASE_FILE = "nightshift.db";

const checkoutRoot = fileURLToPath(new URL("../../../../", import.meta.url));

export type DataDirSystem = {
	platform: NodeJS.Platform;
	home: string;
	env: Record<string, string | undefined>;
};

const currentSystem = (): DataDirSystem => ({
	platform: process.platform,
	home: homedir(),
	env: process.env,
});

export function appDataDir(system: DataDirSystem = currentSystem()): string {
	const { platform, home, env } = system;
	if (platform === "darwin") {
		return join(home, "Library", "Application Support", "Night Shift");
	}
	if (platform === "win32") {
		return join(env.APPDATA || join(home, "AppData", "Roaming"), "Night Shift");
	}
	return join(env.XDG_DATA_HOME || join(home, ".local", "share"), "nightshift");
}

export type DataDirConfig = {
	NIGHTSHIFT_DATA_DIR?: string;
	NIGHTSHIFT_DEV?: boolean;
};

export function resolveDataDir(
	config: DataDirConfig,
	system: DataDirSystem = currentSystem(),
	root = checkoutRoot,
): string {
	const dir = config.NIGHTSHIFT_DATA_DIR?.trim();
	if (dir) {
		return resolve(
			dir.startsWith("~/") ? join(system.home, dir.slice(2)) : dir,
		);
	}
	if (config.NIGHTSHIFT_DEV) return join(root, ".nightshift-dev");
	return appDataDir(system);
}

export function databaseUrl(
	config: { DATABASE_URL?: string },
	dataDir: string,
): string {
	return config.DATABASE_URL?.trim() || `file:${join(dataDir, DATABASE_FILE)}`;
}

export function ensureDataDir(dataDir: string): string {
	mkdirSync(dataDir, { recursive: true });
	return dataDir;
}
