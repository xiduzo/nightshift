import { Text } from "@nightshift/ui-native/components/ui/text";
import { type ReactNode, useState } from "react";
import { RefreshControl, ScrollView } from "react-native";

import { useThemeColors } from "@/shared/theme";

type ScreenProps = {
	children: ReactNode;
	onRefresh?: () => Promise<unknown>;
	summary?: string;
	summaryHint?: string;
};

export const PAGE_SCROLL = {
	contentInsetAdjustmentBehavior: "automatic",
	keyboardShouldPersistTaps: "handled",
	keyboardDismissMode: "interactive",
} as const;

export function useRefreshControl(
	onRefresh: (() => Promise<unknown>) | undefined,
) {
	const [refreshing, setRefreshing] = useState(false);
	const { colors } = useThemeColors();
	if (!onRefresh) return undefined;
	const refresh = async () => {
		setRefreshing(true);
		try {
			await onRefresh();
		} finally {
			setRefreshing(false);
		}
	};
	return (
		<RefreshControl
			refreshing={refreshing}
			onRefresh={refresh}
			tintColor={colors.mutedForeground}
		/>
	);
}

export function Summary({
	text,
	hint,
}: {
	text: string | undefined;
	hint?: string;
}) {
	if (!text) return null;
	return (
		<Text className="text-sm text-muted-foreground" accessibilityHint={hint}>
			{text}
		</Text>
	);
}

export function Screen({
	children,
	onRefresh,
	summary,
	summaryHint,
}: ScreenProps) {
	const refreshControl = useRefreshControl(onRefresh);
	return (
		<ScrollView
			{...PAGE_SCROLL}
			className="flex-1 bg-background"
			contentContainerClassName="flex-grow gap-4 p-4"
			automaticallyAdjustKeyboardInsets
			refreshControl={refreshControl}
		>
			<Summary text={summary} hint={summaryHint} />
			{children}
		</ScrollView>
	);
}
