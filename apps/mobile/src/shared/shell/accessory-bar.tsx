import { Button } from "@nightshift/ui-native/components/ui/button";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { router } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { Pressable, View } from "react-native";

import type { AccessoryBarProps } from "./tabs";

function openNeeds() {
	router.navigate("/");
}

export function AccessoryBar({
	caption,
	label,
	color,
	short,
	action,
}: AccessoryBarProps) {
	const placement = NativeTabs.BottomAccessory.usePlacement();

	if (placement === "inline" || caption === null) {
		return (
			<Pressable
				className="flex-1 justify-center px-4"
				onPress={openNeeds}
				accessibilityRole="button"
				accessibilityHint="Opens Needs you"
			>
				<Text className="text-sm font-semibold" numberOfLines={1}>
					{short}
				</Text>
			</Pressable>
		);
	}

	return (
		<View className="flex-1 flex-row items-center gap-3 pr-1.5 pl-4">
			<Pressable
				className="flex-1"
				onPress={openNeeds}
				accessibilityRole="button"
				accessibilityLabel={`${caption}, ${label}`}
				accessibilityHint="Opens Needs you"
			>
				<Text className="text-xs text-muted-foreground" numberOfLines={1}>
					{caption}
				</Text>
				<Text
					className="text-sm font-semibold"
					style={color ? { color } : undefined}
					numberOfLines={1}
				>
					{label}
				</Text>
			</Pressable>
			{action ? (
				<Button
					size="sm"
					disabled={action.disabled}
					className="rounded-full"
					style={color ? { backgroundColor: color } : undefined}
					onPress={action.onPress}
				>
					<Text>{action.label}</Text>
				</Button>
			) : null}
		</View>
	);
}
