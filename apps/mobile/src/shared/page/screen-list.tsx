import { FlashList, type FlashListProps } from "@shopify/flash-list";
import type { ReactNode } from "react";
import { View } from "react-native";

import { useThemeColors } from "@/shared/theme";
import { PAGE_SCROLL, Summary, useRefreshControl } from "./screen";

type ScreenListProps<T> = Omit<
	FlashListProps<T>,
	| "ListHeaderComponent"
	| "refreshControl"
	| "contentContainerStyle"
	| "contentInsetAdjustmentBehavior"
> & {
	onRefresh?: () => Promise<unknown>;
	summary?: string;
	summaryHint?: string;
	header?: ReactNode;
};

export function ScreenList<T>({
	onRefresh,
	summary,
	summaryHint,
	header,
	...list
}: ScreenListProps<T>) {
	const { colors } = useThemeColors();
	const refreshControl = useRefreshControl(onRefresh);
	return (
		<FlashList
			{...PAGE_SCROLL}
			automaticallyAdjustKeyboardInsets
			style={{ flex: 1, backgroundColor: colors.background }}
			contentContainerStyle={{ padding: 16 }}
			refreshControl={refreshControl}
			ListHeaderComponent={
				<View className="gap-4 pb-4">
					<Summary text={summary} hint={summaryHint} />
					{header}
				</View>
			}
			{...list}
		/>
	);
}
