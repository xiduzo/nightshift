import type {
	NotificationChannel,
	NotificationMessage,
	PushTarget,
	SendResult,
} from "../channels";
import { routeOf, webPathOf } from "../contract";

export type DesktopNotice = {
	id: string;
	title: string;
	body: string;
	open: string;
};

export type DesktopNotifier = {
	show(notice: DesktopNotice): Promise<void>;
	withdraw(id: string): Promise<void>;
};

export type DesktopWindowState = {
	focused: boolean;
	path: string | null;
};

export type DesktopWindow = {
	state(): DesktopWindowState | null;
};

export type DesktopChannelOptions = {
	deviceId: string;
	ownerId: string;
	notifier: DesktopNotifier;
	window?: DesktopWindow;
	streamHere(personId: string): boolean;
};

export function createDesktopChannel(
	options: DesktopChannelOptions,
): NotificationChannel<PushTarget> {
	return {
		async send(target, message): Promise<SendResult> {
			if (!isOwnDesktop(options, target)) return "gone";
			if (onScreen(options, target.personId, message)) return "sent";
			await options.notifier.show(noticeOf(message));
			return "sent";
		},
		async withdraw(target, key) {
			if (!isOwnDesktop(options, target)) return;
			await options.notifier.withdraw(key);
		},
	};
}

function isOwnDesktop(
	options: DesktopChannelOptions,
	target: PushTarget,
): boolean {
	return (
		target.endpoint === options.deviceId && target.personId === options.ownerId
	);
}

function onScreen(
	options: DesktopChannelOptions,
	personId: string,
	message: NotificationMessage,
): boolean {
	const state = options.window?.state() ?? null;
	if (state && !state.focused) return false;
	if (state && state.path !== null) {
		const path = state.path.replace(/\/+$/, "") || "/";
		if (message.kind === "gate-opened" || message.kind === "gates-waiting") {
			return path === "/inbox";
		}
		return message.runId !== null && path === `/runs/${message.runId}`;
	}
	return message.toldInApp === true && options.streamHere(personId);
}

export function noticeOf(message: NotificationMessage): DesktopNotice {
	const base = {
		id: message.key,
		title: message.title,
		open: webPathOf(routeOf(message)),
	};
	switch (message.kind) {
		case "gate-opened":
			return { ...base, body: "Open the inbox to answer it." };
		case "gates-waiting":
			return { ...base, body: "Open the inbox to answer them." };
		case "run-finished":
			return { ...base, body: "Open the run to see its outcome." };
		case "run-failed":
			return { ...base, body: "Open the run to see why it failed." };
		case "device-wait":
			return {
				...base,
				body: message.body ?? "Open the run to see what waits.",
			};
		case "schedule-missed":
			return {
				...base,
				body: message.body ?? "Night Shift was off at its time.",
			};
		case "flow-needs-a-look":
			return {
				...base,
				body: message.body ?? "Open the run to see what changed.",
			};
	}
}
