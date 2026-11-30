import { Stack } from "expo-router";

import type { RunHeaderProps } from "./run-header-types";

const DESTRUCTIVE = "#dc2626";

export function RunHeader({ primary, menu, views }: RunHeaderProps) {
	return (
		<>
			<Stack.Toolbar placement="right">
				{primary ? (
					<Stack.Toolbar.Button
						tintColor={primary.destructive ? DESTRUCTIVE : undefined}
						disabled={primary.disabled}
						onPress={primary.onPress}
						accessibilityHint={primary.subtitle}
					>
						{primary.label}
					</Stack.Toolbar.Button>
				) : null}
				{menu.length > 0 ? (
					<Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel="More actions">
						{menu.map((item) => (
							<Stack.Toolbar.MenuAction
								key={item.key}
								icon={item.icon.sf}
								destructive={item.destructive}
								disabled={item.disabled}
								subtitle={item.subtitle}
								onPress={item.onPress}
							>
								{item.label}
							</Stack.Toolbar.MenuAction>
						))}
					</Stack.Toolbar.Menu>
				) : null}
			</Stack.Toolbar>
			{views.length > 0 ? (
				<Stack.Toolbar>
					{views.flatMap((item, index) => [
						...(index > 0
							? [<Stack.Toolbar.Spacer key={`${item.key}-gap`} />]
							: []),
						<Stack.Toolbar.Button
							key={item.key}
							icon={item.icon.sf}
							disabled={item.disabled}
							accessibilityLabel={item.label}
							accessibilityHint={item.subtitle}
							onPress={item.onPress}
						/>,
					])}
				</Stack.Toolbar>
			) : null}
		</>
	);
}
