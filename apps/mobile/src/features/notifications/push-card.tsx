import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui-native/components/ui/alert";
import { Button } from "@nightshift/ui-native/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@nightshift/ui-native/components/ui/card";
import { Text } from "@nightshift/ui-native/components/ui/text";
import { CircleAlert } from "lucide-react-native";
import { useState } from "react";
import { Linking } from "react-native";

import { askPermission, usePushPermission } from "./permission";
import { canGetPushToken } from "./registration";

function NoPushInThisBuild() {
	if (!__DEV__ || canGetPushToken()) return null;
	return (
		<Alert icon={CircleAlert}>
			<AlertTitle>This build cannot get notifications yet</AlertTitle>
			<AlertDescription>
				Notifications reach this phone only when the app has an Expo project.
				Run eas init, then build the app again.
			</AlertDescription>
		</Alert>
	);
}

export function PushCard() {
	const permission = usePushPermission();
	const [asking, setAsking] = useState(false);

	if (permission === null) return null;
	if (permission === "on") return <NoPushInThisBuild />;

	if (permission === "off") {
		return (
			<>
				<NoPushInThisBuild />
				<Card>
					<CardHeader>
						<CardTitle>Notifications are off</CardTitle>
						<CardDescription>
							Allow them for Night Shift in the Settings app of your phone.
						</CardDescription>
					</CardHeader>
					<CardContent>
						<Button
							size="lg"
							variant="outline"
							onPress={() => void Linking.openSettings()}
							accessibilityHint="Opens the Settings app of your phone"
							className="h-auto min-h-11 py-2"
						>
							<Text>Open Settings</Text>
						</Button>
					</CardContent>
				</Card>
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
			<Card>
				<CardHeader>
					<CardTitle>Get a notification when a Gate waits for you</CardTitle>
					<CardDescription>
						Your phone tells you, also when Night Shift is closed. You can
						answer some Gates from the notification.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Button
						size="lg"
						onPress={() => void turnOn()}
						disabled={asking}
						className="h-auto min-h-11 py-2"
					>
						<Text>Turn on notifications</Text>
					</Button>
				</CardContent>
			</Card>
		</>
	);
}
