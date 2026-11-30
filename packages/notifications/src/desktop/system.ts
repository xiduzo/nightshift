import type { DesktopNotice, DesktopNotifier } from "./desktop";
import { bunPrograms, type Programs, type RunningProgram } from "./programs";

const APP_NAME = "Night Shift";

export type SystemDesktopOptions = {
	pageUrl(path: string): string;
	platform?: NodeJS.Platform;
	env?: Readonly<Record<string, string | undefined>>;
	programs?: Programs;
	onError?: (message: string, error: unknown) => void;
};

export function systemDesktopNotifier(
	options: SystemDesktopOptions,
): DesktopNotifier | null {
	const platform = options.platform ?? process.platform;
	const env = options.env ?? process.env;
	const programs = options.programs ?? bunPrograms();
	const onError =
		options.onError ??
		((message: string, error: unknown) =>
			console.warn(`[notifications] ${message}`, error));

	if (platform === "darwin") {
		const notifier = programs.which("terminal-notifier");
		if (notifier) return terminalNotifier(notifier, programs, options.pageUrl);
		const osascript = programs.which("osascript");
		return osascript ? appleScript(osascript, programs) : null;
	}
	if (platform === "linux") {
		if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
		const notifySend = programs.which("notify-send");
		if (!notifySend) return null;
		return libnotify(notifySend, programs, options.pageUrl, onError);
	}
	return null;
}

function terminalNotifier(
	bin: string,
	programs: Programs,
	pageUrl: (path: string) => string,
): DesktopNotifier {
	return {
		async show(notice) {
			programs.spawn([
				bin,
				"-title",
				APP_NAME,
				"-subtitle",
				notice.title,
				"-message",
				notice.body,
				"-group",
				notice.id,
				"-open",
				pageUrl(notice.open),
			]);
		},
		async withdraw(id) {
			programs.spawn([bin, "-remove", id]);
		},
	};
}

function appleScript(bin: string, programs: Programs): DesktopNotifier {
	return {
		async show(notice) {
			programs.spawn([
				bin,
				"-e",
				"on run argv",
				"-e",
				"display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv)",
				"-e",
				"end run",
				APP_NAME,
				notice.title,
				notice.body,
			]);
		},
		async withdraw() {},
	};
}

type Shown = {
	program: RunningProgram;
	serverId: string | null;
	withdrawn: boolean;
};

function libnotify(
	bin: string,
	programs: Programs,
	pageUrl: (path: string) => string,
	onError: (message: string, error: unknown) => void,
): DesktopNotifier {
	const shown = new Map<string, Shown>();
	let plain = false;

	function showPlain(notice: DesktopNotice): void {
		programs.spawn([bin, `--app-name=${APP_NAME}`, notice.title, notice.body]);
	}

	async function follow(notice: DesktopNotice, entry: Shown): Promise<void> {
		let printed = 0;
		for await (const line of entry.program.lines) {
			printed += 1;
			if (entry.serverId === null && /^\d+$/.test(line)) {
				entry.serverId = line;
			} else if (line === "default" && !entry.withdrawn) {
				const xdgOpen = programs.which("xdg-open");
				if (xdgOpen) programs.spawn([xdgOpen, pageUrl(notice.open)]);
			}
		}
		const code = await entry.program.exited;
		if (shown.get(notice.id) === entry) shown.delete(notice.id);
		if (code !== 0 && printed === 0 && !entry.withdrawn) {
			plain = true;
			showPlain(notice);
		}
	}

	async function withdraw(id: string): Promise<void> {
		const entry = shown.get(id);
		if (!entry) return;
		shown.delete(id);
		entry.withdrawn = true;
		const gdbus = programs.which("gdbus");
		if (entry.serverId && gdbus) {
			programs.spawn([
				gdbus,
				"call",
				"--session",
				"--dest=org.freedesktop.Notifications",
				"--object-path=/org/freedesktop/Notifications",
				"--method=org.freedesktop.Notifications.CloseNotification",
				entry.serverId,
			]);
		}
		entry.program.kill();
	}

	return {
		async show(notice) {
			await withdraw(notice.id);
			if (plain) {
				showPlain(notice);
				return;
			}
			const entry: Shown = {
				program: programs.spawn([
					bin,
					`--app-name=${APP_NAME}`,
					"--print-id",
					"--action=default=Open",
					"--wait",
					notice.title,
					notice.body,
				]),
				serverId: null,
				withdrawn: false,
			};
			shown.set(notice.id, entry);
			follow(notice, entry).catch((error) =>
				onError("A desktop notification did not follow its click.", error),
			);
		},
		withdraw,
	};
}
