import type { HarnessName } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

import { AGENT_BLOCKED, refuseBlocked, type SetupPlace } from "./setup-place";

export type SetupFacts = {
	vendor: string;
	installScript: string;
	installShell: string;
	installEnv: Readonly<Record<string, string>>;
	binDir: string;
	signIn: readonly string[];
	signInHosts: readonly string[];
	signInIo: "pipes" | "terminal";
	program: string;
};

export function installCommand(
	setup: Pick<SetupFacts, "installScript" | "installShell">,
): string {
	return `curl -fsSL ${setup.installScript} | ${setup.installShell}`;
}

export type InstallEnd =
	| { kind: "done"; output: string }
	| { kind: "failed"; code: number; output: string }
	| { kind: "timed-out"; output: string }
	| { kind: "stopped" };

export type RunningInstall = {
	stop(): void;
	ended: Promise<InstallEnd>;
};

export type SignInSight = {
	url: string | null;
	codeNeeded: boolean;
};

export type SignInEnd =
	| { kind: "exited"; code: number }
	| { kind: "timed-out" }
	| { kind: "stopped" };

export type RunningSignIn = {
	sendCode(code: string): void;
	stop(): void;
	ended: Promise<SignInEnd>;
};

export function allowedSetup(
	{ here, harness }: { here: boolean; harness: HarnessName },
	place: SetupPlace,
	catalog: {
		of(harness: HarnessName): SetupFacts | null;
		label(harness: HarnessName): string;
	},
): SetupFacts {
	refuseBlocked(here, place, AGENT_BLOCKED);
	const setup = catalog.of(harness);
	if (!setup) {
		throw new Refusal(
			"invalid",
			`Night Shift cannot install ${catalog.label(harness)} for you. Install it yourself, then add it.`,
		);
	}
	return setup;
}

export function installFailedProblem(
	kind: "timed-out" | "failed",
	label: string,
): string {
	return kind === "timed-out"
		? `The install of ${label} took too long. Night Shift stopped it. Try again.`
		: `Night Shift could not install ${label}. Try again, or read the details.`;
}

export function installMissingProblem(label: string): string {
	return `${label} installed, but Night Shift cannot find it. Restart Night Shift, then try again.`;
}

export function unforeseenInstallProblem(): string {
	return "Night Shift could not run the install. Try again.";
}

export function unforeseenSignInProblem(): string {
	return "Night Shift could not run the sign-in. Try again.";
}

export function signInMissingProblem(label: string): string {
	return `${label} is not signed in yet. Try again.`;
}

export function signInTimeoutProblem(): string {
	return "The sign-in took too long. Night Shift stopped it. Try again.";
}

export function curlNeededProblem(label: string): string {
	return `Night Shift needs curl to download ${label}. Install curl, then try again.`;
}

export function agentNotInstalledProblem(label: string): string {
	return `${label} is not installed on this computer. Install it first.`;
}

export function codeNotWaitingProblem(label: string): string {
	return `${label} is not waiting for a code. Start the sign-in again.`;
}

export function pasteCodeProblem(): string {
	return "Paste the code the sign-in page shows.";
}
