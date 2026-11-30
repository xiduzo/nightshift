import type {
	GlanceSnapshot,
	GlanceTone,
	RunProgress,
} from "@nightshift/client";
import { THEME } from "@nightshift/ui-native/lib/theme";

import { formatTime } from "@/shared/format";

export type SchemeColor = { light: string; dark: string };

function schemeColor(
	key: Exclude<keyof (typeof THEME)["light"], "radius">,
): SchemeColor {
	return { light: THEME.light[key], dark: THEME.dark[key] };
}

const TONE_COLORS: Record<GlanceTone, SchemeColor> = {
	running: schemeColor("statusRunning"),
	finished: schemeColor("statusFinished"),
	stopped: schemeColor("statusStopped"),
	failed: schemeColor("statusFailed"),
	waiting: schemeColor("statusWaiting"),
	sleeping: schemeColor("statusSleeping"),
};

export type InkColors = { text: SchemeColor; muted: SchemeColor };

const INK: InkColors = {
	text: schemeColor("foreground"),
	muted: schemeColor("mutedForeground"),
};

export type WidgetItem = {
	id: string;
	flow: string;
	detail: string;
	light: string;
	dark: string;
};

export type HomeWidgetProps = {
	now: number;
	nowText: string;
	laterText: string;
	items: WidgetItem[];
	ink: InkColors;
};

export function homeWidgetProps(
	snapshot: GlanceSnapshot | null,
): HomeWidgetProps {
	if (!snapshot) {
		return {
			now: 0,
			nowText: "Open Night Shift to connect to your Host",
			laterText: "",
			items: [],
			ink: INK,
		};
	}
	return {
		now: snapshot.now,
		nowText: snapshot.nowText,
		laterText: snapshot.laterText,
		items: snapshot.items.map((item) => ({
			id: item.id,
			flow: item.flow,
			detail: item.detail,
			...TONE_COLORS[item.tone],
		})),
		ink: INK,
	};
}

const TONE_SYMBOLS: Record<GlanceTone, string> = {
	running: "arrow.triangle.2.circlepath",
	waiting: "hand.raised.fill",
	finished: "checkmark.circle.fill",
	failed: "xmark.circle.fill",
	stopped: "pause.circle.fill",
	sleeping: "moon.zzz.fill",
};

export type RunActivityProps = {
	flow: string;
	statusText: string;
	headline: string;
	step: string;
	position: string;
	short: string;
	fraction: number;
	ended: boolean;
	symbol: string;
	startedAt: number;
	endedAt: number;
	deadlineAt: number;
	light: string;
	dark: string;
	staleText: string;
	ink: InkColors;
};

function shortPosition(position: string): string {
	const match = /^Step (\d+) of (\d+)$/.exec(position);
	return match ? `${match[1]}/${match[2]}` : "";
}

export function runActivityProps(
	progress: RunProgress,
	time: (epochMs: number) => string = formatTime,
): RunActivityProps {
	const waiting = progress.status === "waiting";
	const statusText = waiting ? "Needs you" : progress.statusText;
	const detail = waiting
		? progress.deadlineAt
			? `Answer by ${time(progress.deadlineAt)}`
			: "Waits for your answer"
		: progress.position;
	return {
		flow: progress.flow,
		statusText,
		headline: `${statusText} · ${detail}`,
		step: progress.step ?? "",
		position: progress.position,
		short: progress.ended ? "" : shortPosition(progress.position),
		fraction: progress.fraction,
		ended: progress.ended,
		symbol: TONE_SYMBOLS[progress.tone],
		startedAt: progress.startedAt,
		endedAt: progress.endedAt ?? 0,
		deadlineAt: progress.deadlineAt ?? 0,
		...TONE_COLORS[progress.tone],
		staleText: "Open Night Shift to see the latest",
		ink: INK,
	};
}
