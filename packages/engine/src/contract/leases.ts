export type LeaseHolder = {
	runId: string;
	runTitle: string;
	walkerId: string;
	since: number;
};

export type LeaseTake = {
	spaceId: string;
	name: string;
	runId: string;
	runTitle: string;
	walkerId: string;
	ttlMs: number;
};

export type LeaseAnswer =
	| { kind: "held" }
	| { kind: "busy"; holder: LeaseHolder }
	| { kind: "unreachable" };

export type SpaceLease = LeaseHolder & {
	spaceId: string;
	name: string;
	expiresAt: number;
};

export type LeaseHost = {
	take(take: LeaseTake): Promise<Exclude<LeaseAnswer, { kind: "unreachable" }>>;
	renew(input: {
		spaceId: string;
		runId: string;
		names: readonly string[];
		walkerId?: string;
	}): Promise<string[]>;
	release(input: {
		spaceId: string;
		runId: string;
		names?: readonly string[];
		walkerId?: string;
	}): Promise<void>;
};
