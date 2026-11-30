import type {
	DesktopNotifier,
	DesktopWindow,
	DesktopWindowState,
} from "@nightshift/daemon";

type ShowNotification = (options: { title: string; body?: string }) => void;

export function electrobunNotifier(show: ShowNotification): DesktopNotifier {
	return {
		async show(notice) {
			show({ title: notice.title, body: notice.body });
		},
		async withdraw() {},
	};
}

export type WindowTracker = DesktopWindow & {
	opened(): void;
	focused(): void;
	blurred(): void;
	navigated(url: string): void;
	closed(): void;
};

export function trackWindow(): WindowTracker {
	let open = false;
	let focus = false;
	let path: string | null = null;
	return {
		state(): DesktopWindowState {
			return { focused: open && focus, path: open ? path : null };
		},
		opened() {
			open = true;
			focus = true;
			path = null;
		},
		focused() {
			focus = true;
		},
		blurred() {
			focus = false;
		},
		navigated(url) {
			path = pathOf(url);
		},
		closed() {
			open = false;
			focus = false;
			path = null;
		},
	};
}

function pathOf(url: string): string | null {
	try {
		return new URL(url).pathname || "/";
	} catch {
		return null;
	}
}
