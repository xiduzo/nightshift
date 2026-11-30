import { z } from "zod";

export const TARGET_KINDS = ["web", "expo", "desktop"] as const;

export const pushKindSchema = z.enum(TARGET_KINDS);

export type PushTarget = {
	id: string;
	personId: string;
	kind: (typeof TARGET_KINDS)[number];
	name: string;
	platform: string;
	endpoint: string;
	keys: Record<string, string> | null;
	sessionId: string | null;
	createdAt: number;
	lastSeenAt: number | null;
};

export type NewTarget = Omit<PushTarget, "createdAt" | "lastSeenAt"> & {
	at: number;
};

export type PushTargetView = {
	id: string;
	kind: PushTarget["kind"];
	name: string;
	platform: string;
	createdAt: number;
	lastSeenAt: number | null;
};

const targetFields = {
	name: z.string().trim().min(1).max(120),
	platform: z.string().trim().max(60).default(""),
	endpoint: z.string().trim().min(1).max(2048),
	keys: z.record(z.string(), z.string().max(512)).nullable().default(null),
};

export const registerTargetSchema = z.object({
	kind: pushKindSchema,
	...targetFields,
});
export type RegisterTarget = z.input<typeof registerTargetSchema>;

const WEB_PUSH_HOSTS = [
	"fcm.googleapis.com",
	"android.googleapis.com",
	"push.services.mozilla.com",
	"push.apple.com",
	"notify.windows.com",
];

function isWebPushEndpoint(endpoint: string): boolean {
	let url: URL;
	try {
		url = new URL(endpoint);
	} catch {
		return false;
	}
	if (url.protocol !== "https:" || url.port !== "") return false;
	if (url.username !== "" || url.password !== "") return false;
	const host = url.hostname.toLowerCase();
	return WEB_PUSH_HOSTS.some(
		(known) => host === known || host.endsWith(`.${known}`),
	);
}

export function isExpoPushToken(token: unknown): boolean {
	return (
		typeof token === "string" &&
		(((token.startsWith("ExponentPushToken[") ||
			token.startsWith("ExpoPushToken[")) &&
			token.endsWith("]")) ||
			/^[a-z\d]{8}-[a-z\d]{4}-[a-z\d]{4}-[a-z\d]{4}-[a-z\d]{12}$/i.test(token))
	);
}

export const registerScreenSchema = z
	.object({ kind: z.enum(["web", "expo"]), ...targetFields })
	.superRefine((screen, ctx) => {
		if (screen.kind === "web" && !isWebPushEndpoint(screen.endpoint)) {
			ctx.addIssue({
				code: "custom",
				path: ["endpoint"],
				message: "This browser's push service is not one Night Shift knows.",
			});
		}
		if (screen.kind === "expo" && !isExpoPushToken(screen.endpoint)) {
			ctx.addIssue({
				code: "custom",
				path: ["endpoint"],
				message: "This phone's push token is not valid.",
			});
		}
	});

export function phoneSessionsOf(targets: readonly PushTarget[]): string[] {
	return targets.flatMap((target) =>
		target.kind === "expo" && target.sessionId ? [target.sessionId] : [],
	);
}

export function endedPhones(
	targets: readonly PushTarget[],
	live: ReadonlySet<string>,
): PushTarget[] {
	return targets.filter(
		(target) =>
			target.kind === "expo" &&
			target.sessionId !== null &&
			!live.has(target.sessionId),
	);
}

export function targetView(target: PushTarget): PushTargetView {
	return {
		id: target.id,
		kind: target.kind,
		name: target.name,
		platform: target.platform,
		createdAt: target.createdAt,
		lastSeenAt: target.lastSeenAt,
	};
}
