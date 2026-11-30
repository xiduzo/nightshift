import type { HarnessName } from "@nightshift/flows";

import type { SetupPlace } from "../domain/setup-place";
import type {
	RunningInstall,
	RunningSignIn,
	SetupFacts,
	SignInSight,
} from "../domain/setup-runs";

export type SetupProcesses = {
	startInstall(input: {
		command: string;
		extraEnv?: Readonly<Record<string, string>>;
		home: string;
		env: Readonly<Record<string, string | undefined>>;
		timeoutMs?: number;
	}): RunningInstall;
	startSignIn(input: {
		program: string;
		setup: SetupFacts;
		home: string;
		env: Readonly<Record<string, string | undefined>>;
		onSight(sight: SignInSight): void;
		timeoutMs?: number;
	}): RunningSignIn;
};

export type Programs = {
	where(program: string): string | null;
	found(bin: string): string | null;
	putBinsOnPath(): boolean;
	pathInHome(...parts: string[]): string;
};

/** @filledBy engine/wire */
export type AgentCatalog = {
	all(): { harness: HarnessName; label: string; setup: SetupFacts }[];
	of(harness: HarnessName): SetupFacts | null;
	label(harness: HarnessName): string;
	signInCommand(bin: string, setup: SetupFacts): string;
};

/** @filledBy engine/wire */
export type SignInChecks = {
	check(
		harness: HarnessName,
		bin: string,
	): Promise<{
		signIn: "signed_in" | "signed_out" | "unknown";
		account: string | null;
	}>;
};

/** @filledBy engine/ollama */
export type LocalOllama = {
	status(model: string): Promise<{
		where: string | null;
		from: string;
		installed: boolean;
		answers: boolean;
		hasModel: boolean;
		download: {
			percent: number;
			running: boolean;
			error: string | null;
		} | null;
	}>;
	pull(model: string): void;
	cancelPull(model: string): Promise<void>;
	refresh(): Promise<void>;
};

/** @filledBy engine/wire */
export type SetupHere = SetupPlace & {
	home: string;
	env: Record<string, string | undefined>;
	installTimeoutMs?: number;
	signInTimeoutMs?: number;
	startTimeoutMs?: number;
};

/** @filledBy engine/wire */
export type Wait = {
	pause(): Promise<void>;
	now(): number;
};
