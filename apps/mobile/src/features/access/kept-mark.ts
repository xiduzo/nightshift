import { CloudOff } from "lucide-react-native";
import { useMemo } from "react";
import { Alert } from "react-native";

import type { HeaderItem } from "@/shared/header";
import { useSignedIn } from "./host-provider";

const TITLE = "Not up to date";
const MESSAGE =
	"You see what this phone kept. It updates when it reaches your Host.";

export function useKeptMark(): HeaderItem | null {
	const { current, check } = useSignedIn();
	return useMemo(
		() =>
			current
				? null
				: {
						kind: "button",
						key: "not-current",
						label: TITLE,
						hint: "Shows why this may be out of date",
						sf: "icloud.slash",
						icon: CloudOff,
						onPress: () =>
							Alert.alert(TITLE, MESSAGE, [
								{ text: "OK", style: "cancel" },
								{ text: "Try again", onPress: check },
							]),
					},
		[current, check],
	);
}
