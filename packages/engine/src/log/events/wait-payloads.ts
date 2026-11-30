import type { WaitUntil } from "@nightshift/flows";
import type { ResumedBy } from "./run";
import type { Scope } from "./step";

export type PolicyWaitReason = "usage-limit" | "network";
export type WaitReason =
	| PolicyWaitReason
	| WaitUntil["kind"]
	| "device-offline"
	| "lease";

export type HoldSection = { id: string; nodes: readonly string[] };

export type ServiceSpec = {
	start: string;
	ready: { command: string } | { url: string };
	everySeconds: number;
	timeoutMinutes: number;
	stop: string | null;
	env: Record<string, string>;
	secrets?: string[];
};

export type LeaseWait = {
	name: string;
	holder: string | null;
	holderTitle: string | null;
};

export type WaitPayloads = {
	WaitStarted: {
		reason: WaitReason;
		until: number | null;
		message: string;
		since: number;
		signal?: string;
		signalKey?: string;
		signalRules?: { outcome: string; when: string }[];
		deviceId?: string;
		deviceName?: string;
		lease?: LeaseWait;
	};
	LeaseTaken: {
		name: string;
		nodeId: string;
		ttlMinutes: number;
		scope: Scope | null;
		section?: HoldSection;
		again?: true;
	};
	LeaseReleased: { name: string; why: "scope" | "person" | "expired" };
	ServiceStarted: {
		nodeId: string;
		scope: Scope | null;
		section?: HoldSection;
		deviceId: string;
		cwd: string;
		logPath: string;
		pid: number | null;
		startedAt: string | null;
		spec: ServiceSpec;
		again?: true;
	};
	ServiceStopped: {
		nodeId: string;
		scope: Scope | null;
		why: "scope" | "failed" | "stopped";
	};
	WaitEnded: {
		early: boolean;
		signal?: string;
		by?: ResumedBy;
		prompt?: string;
	};
};
