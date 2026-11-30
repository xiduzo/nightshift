import { Bell, BellOff } from "lucide-react-native";
import { useState } from "react";
import { Linking } from "react-native";

import {
	NativeButtonRow,
	NativeRow,
	NativeSection,
	NativeTextRow,
} from "@/shared/native-list";
import { askPermission, usePushPermission } from "./permission";
import { canGetPushToken } from "./registration";

function NoPushInThisBuild() {
	if (!__DEV__ || canGetPushToken()) return null;
	return (
		<NativeSection>
			<NativeTextRow
				text="This build cannot get notifications yet"
				note="Notifications reach this phone only when the app has an Expo project. Run eas init, then build the app again."
			/>
		</NativeSection>
	);
}

export function PushSection() {
	const permission = usePushPermission();
	const [asking, setAsking] = useState(false);

	if (permission === null) return null;
	if (permission === "on") return <NoPushInThisBuild />;

	if (permission === "off") {
		return (
			<>
				<NoPushInThisBuild />
				<NativeSection
					title="Notifications"
					footer="Allow them for Night Shift in the Settings app of your phone."
				>
					<NativeRow
						icon={{ sf: "bell.slash", lucide: BellOff }}
						title="Notifications are off"
					/>
					<NativeButtonRow
						label="Open Settings"
						onPress={() => void Linking.openSettings()}
					/>
				</NativeSection>
			</>
		);
	}

	async function turnOn() {
		setAsking(true);
		try {
			await askPermission();
		} catch {
		} finally {
			setAsking(false);
		}
	}

	return (
		<>
			<NoPushInThisBuild />
			<NativeSection
				title="Notifications"
				footer="Your phone tells you, also when Night Shift is closed. You can answer some Gates from the notification."
			>
				<NativeRow
					icon={{ sf: "bell", lucide: Bell }}
					title="Get a notification when a Gate waits for you"
				/>
				<NativeButtonRow
					label="Turn on notifications"
					disabled={asking}
					onPress={() => void turnOn()}
				/>
			</NativeSection>
		</>
	);
}
