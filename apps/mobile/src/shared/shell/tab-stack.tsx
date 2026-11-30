import { Stack } from "expo-router";

export function TabStack({ title }: { title: string }) {
	return (
		<Stack
			screenOptions={{
				headerLargeTitleEnabled: true,
				headerLargeTitleShadowVisible: false,
				headerShadowVisible: false,
				headerBackButtonDisplayMode: "minimal",
			}}
		>
			<Stack.Screen name="index" options={{ title }} />
		</Stack>
	);
}
