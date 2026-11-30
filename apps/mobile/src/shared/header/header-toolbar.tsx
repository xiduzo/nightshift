import { Stack } from "expo-router";

import type { HeaderToolbarProps } from "./header-items";

export function HeaderToolbar({ placement, items }: HeaderToolbarProps) {
	return (
		<Stack.Toolbar placement={placement}>
			{items.map((item) => {
				if (item.kind === "button") {
					return (
						<Stack.Toolbar.Button
							key={item.key}
							icon={item.text ? undefined : item.sf}
							accessibilityLabel={item.label}
							accessibilityHint={item.hint}
							onPress={item.onPress}
						>
							{item.text}
						</Stack.Toolbar.Button>
					);
				}
				if (item.kind === "menu") {
					return (
						<Stack.Toolbar.Menu
							key={item.key}
							icon={item.sf}
							title={item.title}
							accessibilityLabel={item.label}
							accessibilityHint={item.hint}
							disabled={item.disabled}
						>
							{item.options.map((option) => (
								<Stack.Toolbar.MenuAction
									key={option.value}
									isOn={option.value === item.value}
									onPress={() => item.onChange(option.value)}
								>
									{option.label}
								</Stack.Toolbar.MenuAction>
							))}
						</Stack.Toolbar.Menu>
					);
				}
				return (
					<Stack.Toolbar.View key={item.key} hidesSharedBackground>
						{item.element}
					</Stack.Toolbar.View>
				);
			})}
		</Stack.Toolbar>
	);
}
