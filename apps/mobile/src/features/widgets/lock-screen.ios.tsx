import {
	HStack,
	Image,
	ProgressView,
	Spacer,
	Text,
	VStack,
} from "@expo/ui/swift-ui";
import {
	font,
	foregroundStyle,
	frame,
	lineLimit,
	monospacedDigit,
	multilineTextAlignment,
	padding,
	tint,
} from "@expo/ui/swift-ui/modifiers";
import { asDate, now } from "@nightshift/client";
import {
	createLiveActivity,
	type LiveActivity,
	type LiveActivityEnvironment,
	type LiveActivityFactory,
} from "expo-widgets";
import type { ComponentProps } from "react";
import { type RunActivityProps, runActivityProps } from "./glance-props";
import type { LockScreenPort } from "./lock-screen-port";

const STALE_MS = 10 * 60_000;
const ENDED_STAYS_MS = 30 * 60_000;

type SymbolName = NonNullable<ComponentProps<typeof Image>["systemName"]>;

const WEEK_MS = 7 * 24 * 60 * 60_000;

const layout = (
	props: RunActivityProps,
	environment: LiveActivityEnvironment,
) => {
	"widget";
	const color = environment.colorScheme === "dark" ? props.dark : props.light;
	const stale = environment.isStale && !props.ended;
	const counting = props.deadlineAt > 0 && !props.ended;
	const muted = foregroundStyle({ type: "hierarchical", style: "secondary" });
	const clock = (size: number, width: number) =>
		counting ? (
			<Text
				timerInterval={{
					lower: new Date(props.startedAt),
					upper: new Date(props.deadlineAt),
				}}
				countsDown
				modifiers={[
					font({ size, weight: "semibold" }),
					monospacedDigit(),
					multilineTextAlignment("trailing"),
					foregroundStyle(color),
					frame({ width }),
				]}
			/>
		) : (
			<Text
				timerInterval={{
					lower: new Date(props.startedAt),
					upper: new Date(props.startedAt + WEEK_MS),
				}}
				countsDown={false}
				pauseTime={props.endedAt > 0 ? new Date(props.endedAt) : undefined}
				modifiers={[
					font({ size, weight: "medium" }),
					monospacedDigit(),
					multilineTextAlignment("trailing"),
					muted,
					frame({ width }),
				]}
			/>
		);
	const status = (
		<HStack spacing={6}>
			<Image systemName={props.symbol as SymbolName} color={color} size={15} />
			<Text
				modifiers={[
					font({ weight: "semibold", size: 15 }),
					foregroundStyle(color),
					lineLimit(1),
				]}
			>
				{stale ? props.statusText : props.headline}
			</Text>
		</HStack>
	);
	const body = (
		<VStack alignment="leading" spacing={4}>
			<Text modifiers={[font({ weight: "semibold", size: 17 }), lineLimit(1)]}>
				{props.flow}
			</Text>
			{stale ? (
				<Text modifiers={[font({ size: 15 }), muted, lineLimit(1)]}>
					{props.staleText}
				</Text>
			) : props.step ? (
				<Text modifiers={[font({ size: 15 }), muted, lineLimit(1)]}>
					{props.step}
				</Text>
			) : null}
		</VStack>
	);
	const symbol = (
		<Image systemName={props.symbol as SymbolName} color={color} size={16} />
	);
	return {
		banner: (
			<VStack
				alignment="leading"
				spacing={8}
				modifiers={[padding({ all: 16 })]}
			>
				<HStack spacing={8}>
					{status}
					<Spacer />
					{clock(15, 72)}
				</HStack>
				{body}
				<ProgressView value={props.fraction} modifiers={[tint(color)]} />
			</VStack>
		),
		compactLeading: symbol,
		compactTrailing: counting ? (
			clock(13, 44)
		) : (
			<Text
				modifiers={[
					font({ size: 13, weight: "semibold" }),
					monospacedDigit(),
					foregroundStyle(color),
				]}
			>
				{props.short || props.statusText}
			</Text>
		),
		minimal: symbol,
		expandedLeading: (
			<HStack spacing={6} modifiers={[padding({ leading: 8, top: 8 })]}>
				{symbol}
				<Text
					modifiers={[
						font({ weight: "semibold", size: 15 }),
						foregroundStyle(color),
						lineLimit(1),
					]}
				>
					{props.statusText}
				</Text>
			</HStack>
		),
		expandedTrailing: (
			<VStack
				alignment="trailing"
				modifiers={[padding({ trailing: 8, top: 8 })]}
			>
				{clock(15, 72)}
			</VStack>
		),
		expandedBottom: (
			<VStack
				alignment="leading"
				spacing={8}
				modifiers={[padding({ horizontal: 8, bottom: 8 })]}
			>
				{body}
				<ProgressView value={props.fraction} modifiers={[tint(color)]} />
				<Text modifiers={[font({ size: 13 }), muted, lineLimit(1)]}>
					{props.deadlineAt > 0 && !props.ended
						? props.headline
						: props.position}
				</Text>
			</VStack>
		),
	};
};

let factory: LiveActivityFactory<RunActivityProps> | null = null;

function runActivity(): LiveActivityFactory<RunActivityProps> {
	factory ??= createLiveActivity("RunProgress", layout);
	return factory;
}

function activityOf(key: string): LiveActivity<RunActivityProps> | null {
	return (
		runActivity()
			.getInstances()
			.find((activity) => activity.getId() === key) ?? null
	);
}

const staleDate = () => asDate(now() + STALE_MS);

export const lockScreen: LockScreenPort = {
	available: true,
	refusedText:
		"Your phone does not let Night Shift show Live Activities. Turn them on in Settings > Night Shift, then try again.",
	allow: async () => true,
	show: async (runId, progress) => {
		const activity = runActivity().start(
			runActivityProps(progress),
			`nightshift://runs/${runId}`,
			staleDate(),
		);
		return activity.getId();
	},
	update: async (key, progress) => {
		const activity = activityOf(key);
		if (!activity) return false;
		await activity.update(runActivityProps(progress), staleDate());
		return true;
	},
	end: async (key, progress) => {
		await activityOf(key)?.end(
			{ after: asDate(now() + ENDED_STAYS_MS) },
			runActivityProps(progress),
		);
	},
	remove: async (key) => {
		await activityOf(key)?.end("immediate");
	},
};
