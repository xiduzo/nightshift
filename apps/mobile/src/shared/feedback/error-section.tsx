import { CircleAlert } from "lucide-react-native";

import {
	NativeButtonRow,
	NativeSection,
	NativeTextRow,
} from "@/shared/native-list";
import { useThemeColors } from "@/shared/theme";

export function ErrorSection({
	title,
	message,
	fix,
	onRetry,
}: {
	title: string;
	message: string;
	fix?: string;
	onRetry?: () => void;
}) {
	const { colors } = useThemeColors();
	return (
		<NativeSection>
			<NativeTextRow
				icon={{ sf: "exclamationmark.circle.fill", lucide: CircleAlert }}
				iconColor={colors.destructive}
				text={`**${title}**`}
				note={[message, fix].filter(Boolean).join(" ")}
			/>
			{onRetry ? <NativeButtonRow label="Try again" onPress={onRetry} /> : null}
		</NativeSection>
	);
}
