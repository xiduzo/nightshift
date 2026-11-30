import {
	Button,
	Column,
	HorizontalFloatingToolbar,
	Host,
	Text,
} from "@expo/ui/jetpack-compose";
import { clickable, padding, width } from "@expo/ui/jetpack-compose/modifiers";
import { router } from "expo-router";

import { useThemeColors } from "@/shared/theme";
import type { AccessoryBarProps } from "./tabs";

const BAR_HEIGHT = 64;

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
	const { scheme, colors } = useThemeColors();
	return (
		<Host
			matchContents={{ horizontal: true }}
			style={{ height: BAR_HEIGHT }}
			colorScheme={scheme}
		>
			<HorizontalFloatingToolbar>
				<Column
					verticalArrangement={{ spacedBy: 2 }}
					modifiers={[width(208), padding(12, 6, 8, 6), clickable(openNeeds)]}
				>
					{caption ? (
						<Text style={{ typography: "labelSmall" }} maxLines={1}>
							{caption}
						</Text>
					) : null}
					<Text
						style={{ typography: "titleSmall" }}
						color={caption ? color : undefined}
						maxLines={1}
					>
						{caption ? label : short}
					</Text>
				</Column>
				{action ? (
					<Button
						onClick={action.onPress}
						enabled={!action.disabled}
						colors={
							color
								? {
										containerColor: color,
										contentColor: colors.primaryForeground,
									}
								: undefined
						}
					>
						<Text>{action.label}</Text>
					</Button>
				) : null}
			</HorizontalFloatingToolbar>
		</Host>
	);
}
