import { Icon } from "@nightshift/ui-native/components/ui/icon";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { cn } from "@nightshift/ui-native/lib/utils";
import { type Href, Link } from "expo-router";
import { Check, ChevronRight, type LucideIcon } from "lucide-react-native";
import { Fragment, type ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { iconOf, StatusText } from "@/shared/status";
import { type Look, TONE_CLASS, type Tone } from "@/shared/tone";
import { type Caption, captionParts, partText, rowLabel } from "./caption";

export type ListRowProps = {
	title: string;
	titleLines?: number;
	overline?: string;
	status?: Look;
	caption?: Caption;
	detail?: Caption;
	icon?: LucideIcon;
	tone?: Tone;
	look?: Look;
	iconLabel?: string;
	leading?: ReactNode;
	value?: string;
	valueLabel?: string;
	href?: Href;
	dismissTo?: boolean;
	onPress?: () => void;
	onPressIn?: () => void;
	chevron?: boolean;
	selected?: boolean;
	accessibilityLabel?: string;
	accessibilityHint?: string;
	disabled?: boolean;
};

export function ListRow({
	title,
	titleLines = 2,
	overline,
	status,
	caption,
	detail,
	icon,
	tone,
	look,
	iconLabel,
	leading,
	value,
	valueLabel,
	href,
	dismissTo,
	onPress,
	onPressIn,
	chevron,
	selected,
	accessibilityLabel,
	accessibilityHint,
	disabled,
}: ListRowProps) {
	const opens = href !== undefined || onPress !== undefined;
	const stacked = useWindowDimensions().fontScale >= 1.35;
	const leadIcon = icon ?? (look ? iconOf(look.icon) : undefined);
	const leadTone = tone ?? look?.tone ?? "neutral";
	const label =
		accessibilityLabel ??
		rowLabel({
			iconLabel: iconLabel ?? look?.label,
			title,
			overline,
			status: status?.label,
			caption,
			detail,
			value,
			valueLabel,
		});

	const body = (
		<View className="min-h-14 flex-row items-center gap-3 px-4 py-3">
			{leading ? (
				leading
			) : leadIcon ? (
				<View className="size-8 items-center justify-center">
					<Icon
						as={leadIcon}
						className={cn("size-5", TONE_CLASS[leadTone].text)}
					/>
				</View>
			) : null}
			<View className="flex-1 gap-0.5">
				{overline ? (
					<Text className="text-xs text-muted-foreground" numberOfLines={1}>
						{overline}
					</Text>
				) : null}
				<Text className="text-base font-medium" numberOfLines={titleLines}>
					{title}
				</Text>
				{status ? <StatusText look={status} /> : null}
				<CaptionLine caption={caption} />
				<CaptionLine caption={detail} />
				{value && stacked ? (
					<Text className="text-sm text-muted-foreground tabular-nums">
						{value}
					</Text>
				) : null}
			</View>
			{value && !stacked ? (
				<Text className="text-sm text-muted-foreground tabular-nums">
					{value}
				</Text>
			) : null}
			{selected ? (
				<Icon as={Check} className="size-5 text-foreground" />
			) : (chevron ?? (opens && selected === undefined)) ? (
				<Icon as={ChevronRight} className="size-4 text-muted-foreground" />
			) : null}
		</View>
	);

	if (!opens) {
		return (
			<View
				accessible
				accessibilityLabel={label}
				accessibilityHint={accessibilityHint}
			>
				{body}
			</View>
		);
	}
	const row = (
		<Pressable
			onPress={onPress}
			onPressIn={onPressIn}
			disabled={disabled}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityHint={accessibilityHint}
			accessibilityState={{ disabled, selected }}
			className={cn("active:bg-accent", disabled && "opacity-50")}
		>
			{body}
		</Pressable>
	);
	return href !== undefined ? (
		<Link href={href} dismissTo={dismissTo} asChild>
			{row}
		</Link>
	) : (
		row
	);
}

function CaptionLine({ caption }: { caption: Caption | undefined }) {
	const parts = captionParts(caption);
	if (parts.length === 0) return null;
	return (
		<Text className="text-sm text-muted-foreground" numberOfLines={1}>
			{parts.map((part, index) => (
				<Fragment key={index}>
					{index > 0 ? " · " : null}
					{typeof part === "string" ? (
						part
					) : (
						<Text
							className={cn(
								"text-sm text-muted-foreground",
								part.mono && "font-mono",
								part.tone && cn("font-medium", TONE_CLASS[part.tone].text),
							)}
						>
							{partText(part)}
						</Text>
					)}
				</Fragment>
			))}
		</Text>
	);
}
