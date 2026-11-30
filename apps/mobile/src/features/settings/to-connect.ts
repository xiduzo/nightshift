import { router } from "expo-router";

export function goToConnect() {
	if (router.canDismiss()) router.dismissAll();
	router.replace("/connect");
}
