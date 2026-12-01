import type { PushData, PushRoute, ShownNotification } from "../notifications";

export type Notice = {
	data: PushData;
	route: PushRoute;
	title: string;
	describe(): Promise<{ title: string; body?: string }>;
};

export type ListedNotification = ShownNotification & {
	dismiss(): Promise<void> | void;
};

export type ShownNotifications = {
	show(notice: Notice): void | Promise<void>;
	close(key: string): void | Promise<void>;
	list(): Promise<readonly ListedNotification[]>;
};

export class ScreenUnavailable extends Error {}
