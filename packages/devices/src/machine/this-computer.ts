import { existsSync } from "node:fs";
import { hostname } from "node:os";

export function inContainer(): boolean {
	return existsSync("/.dockerenv") || existsSync("/run/.containerenv");
}

export const thisComputer = {
	hostName: (): string => hostname(),
	inContainer,
	platform: (): string => process.platform,
	env: (): Record<string, string | undefined> => process.env,
};
