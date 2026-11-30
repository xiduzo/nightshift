import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { putAgentBinsOnPath } from "@nightshift/agents";
import type { AuthConfig } from "@nightshift/auth";
import { ensureDataDir, resolveDataDir } from "@nightshift/db/data-dir";

export type DaemonEnv = Omit<AuthConfig, "BETTER_AUTH_SECRET"> & {
	readonly BETTER_AUTH_SECRET?: string;
	readonly NODE_ENV?: string;
	readonly DATABASE_URL?: string;
	readonly NIGHTSHIFT_DATA_DIR?: string;
	readonly NIGHTSHIFT_DEV?: string;
	readonly NIGHTSHIFT_DEV_LINK_HOST?: string;
	readonly NIGHTSHIFT_SCHEDULER?: string;
	readonly NIGHTSHIFT_KEY_STORE?: string;
	readonly NIGHTSHIFT_LISTEN?: string;
	readonly NIGHTSHIFT_TLS_CERT?: string;
	readonly NIGHTSHIFT_TLS_KEY?: string;
	readonly NIGHTSHIFT_REQUIRE_TWO_FACTOR?: string;
	readonly NIGHTSHIFT_DESKTOP_NOTIFICATIONS?: string;
	readonly EXPO_ACCESS_TOKEN?: string;
	readonly [name: string]: string | undefined;
};

type Env = Record<string, string | undefined>;

export const AUTH_SECRET_FILE = "auth-secret";

export function prepareDaemonEnv(options: {
	port: number;
	url: string;
	uiOrigin: string;
	env?: Env;
}): { dataDir: string; env: DaemonEnv } {
	const env = options.env ?? process.env;
	env.NODE_ENV ??= "production";
	env.PORT = String(options.port);
	env.BETTER_AUTH_URL ??= options.url;
	env.CORS_ORIGIN ??= options.uiOrigin;
	putAgentBinsOnPath(env);

	const dataDir = ensureDataDir(
		resolveDataDir({
			NIGHTSHIFT_DATA_DIR: env.NIGHTSHIFT_DATA_DIR,
			NIGHTSHIFT_DEV: env.NIGHTSHIFT_DEV === "true",
		}),
	);
	env.BETTER_AUTH_SECRET ??= authSecret(env, dataDir);
	return { dataDir, env: env as DaemonEnv };
}

export function authSecret(env: Env, dataDir: string): string {
	const given = [
		env.BETTER_AUTH_SECRET_FILE,
		secretsDir(env) && join(secretsDir(env) as string, "BETTER_AUTH_SECRET"),
	];
	for (const file of given) {
		if (!file || !existsSync(file)) continue;
		const value = readFileSync(file, "utf8").trim();
		if (value.length < 32) {
			throw new Error(
				`The auth secret in ${file} is too short. Use at least 32 characters.`,
			);
		}
		return value;
	}
	const file = join(dataDir, AUTH_SECRET_FILE);
	if (existsSync(file)) {
		const saved = readFileSync(file, "utf8").trim();
		if (saved.length >= 32) return saved;
	}
	const secret = randomBytes(32).toString("hex");
	writeFileSync(file, secret, { mode: 0o600 });
	return secret;
}

export function daemonAuthSecret(
	env: Env,
	dataDir: string,
	log: (line: string) => void = console.warn,
): string {
	const set = env.BETTER_AUTH_SECRET?.trim();
	if (set) return set;
	if (env.NODE_ENV === "production") {
		throw new Error(
			"BETTER_AUTH_SECRET is not set. Night Shift needs a secret of at least 32 characters in production.",
		);
	}
	const secret = authSecret(env, dataDir);
	log(
		`BETTER_AUTH_SECRET is not set: this ${env.NODE_ENV ?? "development"} daemon uses the dev default in ${join(dataDir, AUTH_SECRET_FILE)}. Set BETTER_AUTH_SECRET in production.`,
	);
	return secret;
}

export const SECRETS_KEY_FILE = "secrets-key";

export function secretsKey(env: Env, dataDir: string): string {
	const set = env.NIGHTSHIFT_SECRETS_KEY?.trim();
	if (set) return checkedSecretsKey(set, "NIGHTSHIFT_SECRETS_KEY");
	const given = [
		env.NIGHTSHIFT_SECRETS_KEY_FILE,
		secretsDir(env) &&
			join(secretsDir(env) as string, "NIGHTSHIFT_SECRETS_KEY"),
	];
	for (const file of given) {
		if (!file || !existsSync(file)) continue;
		return checkedSecretsKey(readFileSync(file, "utf8").trim(), file);
	}
	const file = join(dataDir, SECRETS_KEY_FILE);
	if (existsSync(file)) {
		const saved = readFileSync(file, "utf8").trim();
		if (saved.length >= 32) return saved;
	}
	const key = randomBytes(32).toString("hex");
	writeFileSync(file, key, { mode: 0o600 });
	return key;
}

function checkedSecretsKey(value: string, from: string): string {
	if (value.length < 32) {
		throw new Error(
			`The secrets key in ${from} is too short. Use at least 32 characters.`,
		);
	}
	return value;
}

export function secretsDir(env: Env = process.env): string | null {
	return (
		env.NIGHTSHIFT_SECRETS_DIR?.trim() || env.CREDENTIALS_DIRECTORY || null
	);
}

export function secretFiles(dir: string | null): Record<string, string> {
	if (!dir || !existsSync(dir)) return {};
	const out: Record<string, string> = {};
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(entry.name)) continue;
		if (!entry.isFile() && !entry.isSymbolicLink()) continue;
		try {
			out[entry.name] = readFileSync(join(dir, entry.name), "utf8").replace(
				/\r?\n$/,
				"",
			);
		} catch {}
	}
	return out;
}

const WEB_PUSH_FALLBACK_SUBJECT = "https://github.com/xiduzo/nightshift";

export function webPushSubject(env: DaemonEnv): string {
	for (const value of [env.BETTER_AUTH_URL, env.CORS_ORIGIN]) {
		if (!value) continue;
		try {
			const url = new URL(value);
			const local =
				url.hostname === "localhost" ||
				url.hostname.endsWith(".localhost") ||
				url.hostname.endsWith(".local") ||
				/^(127\.|10\.|192\.168\.|\[::1\])/.test(url.hostname);
			if (url.protocol === "https:" && !local) return url.origin;
		} catch {}
	}
	return WEB_PUSH_FALLBACK_SUBJECT;
}
