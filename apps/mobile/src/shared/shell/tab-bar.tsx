import { NativeTabs } from "expo-router/native-tabs";

import { useThemeColors } from "@/shared/theme";
import type { TabBarProps } from "./tabs";

export function TabBar({ waiting, needsLabel, accessory }: TabBarProps) {
	const { colors } = useThemeColors();
	return (
		<NativeTabs tintColor={colors.primary}>
			{accessory ? (
				<NativeTabs.BottomAccessory>{accessory}</NativeTabs.BottomAccessory>
			) : null}
			<NativeTabs.Trigger name="(needs)" accessibilityLabel={needsLabel}>
				<NativeTabs.Trigger.Icon
					sf={{ default: "hand.raised", selected: "hand.raised.fill" }}
				/>
				<NativeTabs.Trigger.Label>Needs you</NativeTabs.Trigger.Label>
				{waiting > 0 ? (
					<NativeTabs.Trigger.Badge>{String(waiting)}</NativeTabs.Trigger.Badge>
				) : null}
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="runs">
				<NativeTabs.Trigger.Icon
					sf={{ default: "moon", selected: "moon.fill" }}
				/>
				<NativeTabs.Trigger.Label>Runs</NativeTabs.Trigger.Label>
			</NativeTabs.Trigger>
		</NativeTabs>
	);
}
