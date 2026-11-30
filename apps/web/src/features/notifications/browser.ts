import type { ListedNotification } from "@nightshift/client";
import { now } from "@nightshift/client";

const SERVICE_WORKER = "/sw.js";

const SCREEN_ID_KEY = "nightshift.notifications.screen";

export function inDesktopApp(): boolean {
	return (
		typeof window !== "undefined" &&
		(window as { nightshiftDesktop?: unknown }).nightshiftDesktop === true
	);
}

export function notificationsSupported(): boolean {
	return typeof window !== "undefined" && "Notification" in window;
}

export function pushSupported(): boolean {
	return (
		notificationsSupported() &&
		window.isSecureContext &&
		"serviceWorker" in navigator &&
		"PushManager" in window
	);
}

export type BrowserFacts = {
	userAgent: string;
	platform: string;
	maxTouchPoints: number;
	standalone: boolean;
};

export function homeScreenNeeded(facts: BrowserFacts): boolean {
	const iPhoneOrIPad =
		/iPhone|iPad|iPod/.test(facts.userAgent) ||
		(facts.platform === "MacIntel" && facts.maxTouchPoints > 1);
	return iPhoneOrIPad && !facts.standalone;
}

export function needsHomeScreen(): boolean {
	if (typeof window === "undefined" || typeof navigator === "undefined") {
		return false;
	}
	return homeScreenNeeded({
		userAgent: navigator.userAgent,
		platform: navigator.platform,
		maxTouchPoints: navigator.maxTouchPoints,
		standalone:
			window.matchMedia?.("(display-mode: standalone)").matches === true ||
			(navigator as { standalone?: boolean }).standalone === true,
	});
}

export async function serviceWorker(): Promise<ServiceWorkerRegistration | null> {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
		return null;
	}
	if (!window.isSecureContext) return null;
	try {
		await navigator.serviceWorker.register(SERVICE_WORKER);
		return await navigator.serviceWorker.ready;
	} catch {
		return null;
	}
}

export async function showNotification(options: {
	key: string;
	kind: string;
	title: string;
	body?: string;
	path: string;
	onClick: () => void;
}): Promise<void> {
	if (inDesktopApp()) return;
	if (!notificationsSupported() || Notification.permission !== "granted") {
		return;
	}
	const registration = await serviceWorker();
	if (registration) {
		await registration.showNotification(options.title, {
			tag: options.key,
			body: options.body,
			icon: "/favicon.svg",
			data: { path: options.path, kind: options.kind, shownAt: now() },
		});
		return;
	}
	try {
		const notification = new Notification(options.title, {
			tag: options.key,
			body: options.body,
		});
		notification.onclick = () => {
			window.focus();
			options.onClick();
			notification.close();
		};
	} catch {}
}

export async function closeNotifications(key: string): Promise<void> {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
		return;
	}
	const registration = await navigator.serviceWorker.getRegistration();
	const shown = (await registration?.getNotifications({ tag: key })) ?? [];
	for (const notification of shown) notification.close();
}

export async function listNotifications(): Promise<ListedNotification[]> {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
		return [];
	}
	const registration = await navigator.serviceWorker.getRegistration();
	return ((await registration?.getNotifications()) ?? []).map(
		(notification) => ({
			key: notification.tag || null,
			at: shownAtOf(notification.data),
			dismiss: () => notification.close(),
		}),
	);
}

function shownAtOf(data: unknown): number {
	const shownAt = (data as { shownAt?: unknown } | null)?.shownAt;
	return typeof shownAt === "number" ? shownAt : Number.POSITIVE_INFINITY;
}

export function onNotificationClick(open: (path: string) => void): () => void {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
		return () => {};
	}
	const listener = (event: MessageEvent) => {
		const data = event.data as { type?: unknown; path?: unknown } | null;
		if (data?.type === "nightshift:open" && typeof data.path === "string") {
			open(data.path);
		}
	};
	navigator.serviceWorker.addEventListener("message", listener);
	return () => navigator.serviceWorker.removeEventListener("message", listener);
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
	const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
	const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
	const text = atob(padded);
	const bytes = new Uint8Array(new ArrayBuffer(text.length));
	for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
	return bytes;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
	if (!a || a.byteLength !== b.byteLength) return false;
	const view = new Uint8Array(a);
	return view.every((byte, i) => byte === b[i]);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
	if (!pushSupported()) return null;
	const registration = await navigator.serviceWorker.getRegistration();
	return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function subscribe(publicKey: string): Promise<PushSubscription> {
	const registration = await serviceWorker();
	if (!registration) {
		throw new Error("This browser cannot get notifications from Night Shift.");
	}
	const key = keyBytes(publicKey);
	const existing = await registration.pushManager.getSubscription();
	if (existing && sameKey(existing.options.applicationServerKey, key)) {
		return existing;
	}
	await existing?.unsubscribe();
	return registration.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: key,
	});
}

export function subscriptionParts(subscription: PushSubscription): {
	endpoint: string;
	keys: Record<string, string>;
} {
	const json = subscription.toJSON();
	return { endpoint: subscription.endpoint, keys: { ...json.keys } };
}

export function browserName(): { name: string; platform: string } {
	if (typeof navigator === "undefined") {
		return { name: "Browser", platform: "" };
	}
	const agent = navigator.userAgent;
	const browser = /Edg\//.test(agent)
		? "Edge"
		: /OPR\//.test(agent)
			? "Opera"
			: /Firefox\//.test(agent)
				? "Firefox"
				: /Chrome\//.test(agent)
					? "Chrome"
					: /Safari\//.test(agent)
						? "Safari"
						: "Browser";
	const system = /iPhone|iPad/.test(agent)
		? "iOS"
		: /Android/.test(agent)
			? "Android"
			: /Mac OS X/.test(agent)
				? "macOS"
				: /Windows/.test(agent)
					? "Windows"
					: /Linux/.test(agent)
						? "Linux"
						: null;
	return {
		name: system ? `${browser} on ${system}` : browser,
		platform: browser.toLowerCase(),
	};
}

export function ownScreenId(): string | null {
	try {
		return localStorage.getItem(SCREEN_ID_KEY);
	} catch {
		return null;
	}
}

export function setOwnScreenId(id: string | null): void {
	try {
		if (id) localStorage.setItem(SCREEN_ID_KEY, id);
		else localStorage.removeItem(SCREEN_ID_KEY);
	} catch {}
}

export class BrowserPushProblem extends Error {}

export function browserPushErrorText(
	error: unknown,
	turningOn: boolean,
): string {
	if (error instanceof BrowserPushProblem) return error.message;
	return turningOn
		? "Notifications in this browser did not turn on. Try again, or check the notification settings of this browser."
		: "Notifications in this browser did not turn off. Try again.";
}
