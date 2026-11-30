import { PushSection } from "@/features/notifications";
import { NativeList } from "@/shared/native-list";
import { AccountSection } from "./account-section";
import { AppearanceSection } from "./appearance-section";
import { NotificationSections } from "./notification-sections";
import { ThisPhoneSection } from "./this-phone-section";

export function SettingsScreen() {
	return (
		<NativeList>
			<AccountSection />
			<PushSection />
			<NotificationSections />
			<AppearanceSection />
			<ThisPhoneSection />
		</NativeList>
	);
}
