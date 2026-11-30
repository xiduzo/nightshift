import type { MergePreview, MergeResult } from "../contract";
import type { HostRole } from "./host-links";

export type LinkStatus =
	| "connecting"
	| "online"
	| "offline"
	| "outdated"
	| "revoked";

export type LinkedHost = {
	hostId: string;
	name: string;
	role: HostRole;
	homeHost: boolean;
	addresses: string[];
	address: string | null;
	status: LinkStatus;
	since: number;
	fingerprint: string | null;
	update: string | null;
};

export type JoinProgress =
	| {
			kind: "code";
			userCode: string;
			verificationUri: string | null;
			verificationUriComplete: string | null;
			fingerprint: string | null;
			expiresAt: number;
	  }
	| {
			kind: "joined";
			hostId: string;
			hostName: string;
			role: HostRole;
			hostAdmin: boolean;
			restart?: boolean;
	  }
	| { kind: "merge-preview"; preview: MergePreview }
	| { kind: "merged"; result: MergeResult }
	| { kind: "merge-skipped"; reason: string };
