import { now } from "@nightshift/time";
import { firstLine, probe, resolveBin } from "./probe";

export type AgentSignIn = "signed_in" | "signed_out" | "unknown";

export type CliCheck = {
	bin: string;
	path: string | null;
	version: string | null;
	account: string | null;
	signIn: AgentSignIn;
	facts: { label: string; value: string }[];
	problem: string | null;
	checkedAt: number;
};

export async function baseCheck(
	bin: string,
	label: string,
): Promise<CliCheck & { resolved: string | null }> {
	const path = await resolveBin(bin);
	const base = {
		bin,
		path,
		resolved: path,
		version: null,
		account: null,
		signIn: "unknown" as const,
		facts: [],
		problem: null,
		checkedAt: now(),
	};
	if (!path) {
		return {
			...base,
			problem: bin.includes("/")
				? `Nothing is installed at ${bin}. Check the path.`
				: `${label} is not installed, or Night Shift cannot find it. Install it, or enter its path.`,
		};
	}
	try {
		const out = await probe([path, "--version"]);
		if (out.code !== 0) {
			return {
				...base,
				problem:
					firstLine(out.stderr) ??
					`${label} failed when Night Shift checked its version.`,
			};
		}
		return { ...base, version: firstLine(out.stdout) };
	} catch (error) {
		return { ...base, problem: String(error) };
	}
}

export async function checkCustomAgent(
	command: string,
	label: string,
): Promise<CliCheck> {
	const path = await resolveBin(command);
	const check: CliCheck = {
		bin: command,
		path,
		version: null,
		account: null,
		signIn: "unknown",
		facts: [],
		problem: null,
		checkedAt: now(),
	};
	if (!path) {
		return {
			...check,
			problem: command.includes("/")
				? `Nothing is installed at ${command}. Check the path.`
				: `Night Shift cannot find ${command} on this computer. Install ${label}, or enter the full path of its command.`,
		};
	}
	try {
		const out = await probe([path, "--version"]);
		return out.code === 0
			? { ...check, version: firstLine(out.stdout) }
			: check;
	} catch {
		return check;
	}
}
