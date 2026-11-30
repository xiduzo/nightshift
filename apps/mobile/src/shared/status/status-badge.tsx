import { Badge } from "@nightshift/ui-native/components/ui/badge";
import { Icon } from "@nightshift/ui-native/components/ui/icon";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { cn } from "@nightshift/ui-native/lib/utils";
import { View } from "react-native";
import { type Look, TONE_CLASS } from "@/shared/tone";
import { iconOf } from "./icons";

export function StatusBadge({
	look,
	className,
}: {
	look: Look;
	className?: string;
}) {
	const tone = TONE_CLASS[look.tone];
	return (
		<Badge variant="outline" className={cn(tone.badge, className)}>
			<Icon as={iconOf(look.icon)} className={cn("size-3", tone.text)} />
			<Text className={tone.text} numberOfLines={1}>
				{look.label}
			</Text>
		</Badge>
	);
}

export function StatusText({
	look,
	className,
}: {
	look: Look;
	className?: string;
}) {
	const tone = TONE_CLASS[look.tone];
	return (
		<View className={cn("flex-row items-center gap-1", className)}>
			<Icon as={iconOf(look.icon)} className={cn("size-3.5", tone.text)} />
			<Text className={cn("text-sm font-medium", tone.text)} numberOfLines={1}>
				{look.label}
			</Text>
		</View>
	);
}
