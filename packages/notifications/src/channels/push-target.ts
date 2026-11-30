export const PUSH_KINDS = ["web", "expo", "desktop"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

export type PushTarget = {
	id: string;
	personId: string;
	kind: PushKind;
	name: string;
	platform: string;
	endpoint: string;
	keys: Record<string, string> | null;
	sessionId: string | null;
	createdAt: number;
	lastSeenAt: number | null;
};
