import { Stack } from "expo-router";
import { View } from "react-native";

import { HeaderButton } from "./header-button";
import type { HeaderToolbarProps } from "./header-items";
import { HeaderMenu } from "./header-menu";

export function HeaderToolbar({ placement, items }: HeaderToolbarProps) {
	return (
		<Stack.Toolbar placement={placement} asChild>
			<View
				className={`flex-row items-center gap-2 ${placement === "left" ? "mr-4" : ""}`}
			>
				{items.map((item) => {
					if (item.kind === "button") {
						return (
							<HeaderButton
								key={item.key}
								icon={item.icon}
								label={item.label}
								hint={item.hint}
								onPress={item.onPress}
							/>
						);
					}
					if (item.kind === "menu") {
						return <HeaderMenu key={item.key} item={item} />;
					}
					return <View key={item.key}>{item.element}</View>;
				})}
			</View>
		</Stack.Toolbar>
	);
}
