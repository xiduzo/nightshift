import {
	answerGate,
	gateRefusalText,
	glanceLooks,
	glanceSnapshot,
	now,
	PUSH_ANDROID_CHANNEL,
	PUSH_CATEGORY,
	type PushData,
	pushDataOf,
	type ReadGate,
	unreachableAnswerText,
	withdrawKeyOf,
} from "@nightshift/client";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";

import { savedHost } from "@/features/access";
import { updateGlance } from "@/features/widgets";
import { formatTime } from "@/shared/format";
import { defineCategories } from "./categories";
import { inFrontPlace, showBanner } from "./in-front";
import { lockScreenAnswer } from "./lock-answer";
import { answerOfAction, showInFront, taskDataOf } from "./push-data";
import { dismissKey, dismissOne, dismissStale } from "./shown";

const TASK = "nightshift-push";

const handled = new Set<string>();

async function answerFromButton(
	response: Notifications.NotificationResponse,
): Promise<void> {
	const { identifier, content } = response.notification.request;
	const data = pushDataOf(content.data);
	const answer = answerOfAction(response.actionIdentifier, data);
	if (!answer || !data) return;
	const once = `${identifier}:${response.actionIdentifier}`;
	if (handled.has(once)) return;
	handled.add(once);
	try {
		const host = await savedHost();
		if (!host) throw new Error("This phone has no Host.");
		const result = await answerGate(
			host.client,
			lockScreenAnswer(answer) as unknown as Parameters<typeof answerGate>[1],
		);
		if (result.kind === "refused" && result.refusal === "needs-app") {
			await tellAnswerInApp(data);
		} else if (result.kind === "refused" && result.refusal !== "closed") {
			await tellNotSent(data);
		}
	} catch (error) {
		const unreachable = unreachableAnswerText(error);
		await (unreachable
			? tellOpenGate(data, {
					title: unreachable.title,
					body: unreachable.description,
				})
			: tellNotSent(data));
	} finally {
		Notifications.clearLastNotificationResponse();
		await dismissOne(identifier);
	}
}

function tellNotSent(data: PushData): Promise<void> {
	return tellOpenGate(data, {
		title: "Your answer was not sent",
		body: "Open the Gate to answer it there.",
	});
}

function tellAnswerInApp(data: PushData): Promise<void> {
	const { title, description } = gateRefusalText("needs-app");
	return tellOpenGate(data, { title, body: description });
}

async function tellOpenGate(
	data: PushData,
	text: { title: string; body: string },
): Promise<void> {
	const { options: _buttons, ...ids } = data;
	await Notifications.scheduleNotificationAsync({
		content: {
			...text,
			data: ids,
			categoryIdentifier: PUSH_CATEGORY.open,
		},
		trigger:
			Platform.OS === "android"
				? { channelId: PUSH_ANDROID_CHANNEL.gates }
				: null,
	}).catch(() => undefined);
}

async function refreshGlance(): Promise<readonly ReadGate[] | null> {
	const host = await savedHost();
	if (!host) {
		updateGlance(null);
		return null;
	}
	const [gates, summary] = await Promise.all([
		host.client.gates.list(),
		host.client.dashboard.summary({ everySpace: true }).catch(() => undefined),
	]);
	updateGlance(
		glanceSnapshot({
			gates,
			looks: glanceLooks(summary?.watch),
			time: formatTime,
		}),
	);
	return gates;
}

async function onTask({
	data,
}: TaskManager.TaskManagerTaskBody<Notifications.NotificationTaskPayload>) {
	if (data && "actionIdentifier" in data) {
		await answerFromButton(data);
		await refreshGlance().catch(() => undefined);
		return Notifications.BackgroundNotificationTaskResult.NoData;
	}
	const key = withdrawKeyOf(taskDataOf(data));
	if (!key) return Notifications.BackgroundNotificationTaskResult.NoData;
	await dismissKey(key).catch(() => undefined);
	const open = await refreshGlance().catch(() => null);
	if (open) await dismissStale(open, now()).catch(() => undefined);
	return Notifications.BackgroundNotificationTaskResult.NewData;
}

function handleInFront(
	notification: Notifications.Notification,
): Notifications.NotificationBehavior {
	if (AppState.currentState !== "active") {
		return {
			shouldShowBanner: true,
			shouldShowList: true,
			shouldPlaySound: true,
			shouldSetBadge: false,
		};
	}
	const data = pushDataOf(notification.request.content.data);
	const isGate = data?.kind === "gate-opened" || data?.kind === "gates-waiting";
	const shows = showInFront(data, inFrontPlace());
	if (data && shows) {
		showBanner({
			title: notification.request.content.title ?? "A Gate waits for you",
			data,
		});
	}
	return {
		shouldShowBanner: false,
		shouldShowList: isGate ? shows : true,
		shouldPlaySound: false,
		shouldSetBadge: false,
	};
}

let started = false;

export function startPushHandling(): void {
	if (started) return;
	started = true;
	TaskManager.defineTask(TASK, onTask);
	void Notifications.registerTaskAsync(TASK).catch(() => undefined);
	void defineCategories().catch(() => undefined);
	Notifications.setNotificationHandler({
		handleNotification: async (notification) => handleInFront(notification),
	});
	Notifications.addNotificationResponseReceivedListener((response) => {
		void answerFromButton(response);
	});
	const last = Notifications.getLastNotificationResponse();
	if (last) void answerFromButton(last);
	Notifications.addNotificationReceivedListener((notification) => {
		const key = withdrawKeyOf(notification.request.content.data);
		if (key) void dismissKey(key).catch(() => undefined);
	});
}
