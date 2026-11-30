import type { PushRoute } from "@nightshift/client";
import { router } from "expo-router";

import { phoneRouteOf } from "./push-data";

export function openPhoneRoute(route: PushRoute): void {
	const href = phoneRouteOf(route);
	if (href.pathname === "/") router.dismissTo(href);
	else router.push(href);
}
