import { useFollowHost } from "@nightshift/client";
import { Redirect, useSegments } from "expo-router";
import { useEffect } from "react";

import { useHost, useSignedIn } from "@/features/access";
import {
	needsTabLabel,
	useNeedsAccessory,
	useNeedsCount,
} from "@/features/gates";
import { phoneNotifications, usePhonePush } from "@/features/notifications";
import { useRememberedSpace } from "@/features/spaces";
import {
	LockScreenRuns,
	updateGlance,
	useHomeWidget,
} from "@/features/widgets";
import { useInFront } from "@/shared/in-front";
import { AccessoryBar } from "./accessory-bar";
import { TabBar } from "./tab-bar";

export function AppTabs() {
	const { state } = useHost();
	useEffect(() => {
		if (state.status === "signed-out") updateGlance(null);
	}, [state.status]);
	if (state.status === "loading") return null;
	if (state.status === "signed-out") return <Redirect href="/connect" />;
	return <SignedInTabs />;
}

function SignedInTabs() {
	const { host } = useSignedIn();
	const inFront = useInFront();
	useRememberedSpace();
	useFollowHost(host, {
		shown: phoneNotifications,
		enabled: inFront,
		phone: true,
	});
	usePhonePush();
	useHomeWidget();
	const waiting = useNeedsCount();
	const accessory = useNeedsAccessory(waiting);
	const onRuns = useSegments().includes("runs" as never);

	return (
		<>
			<LockScreenRuns />
			<TabBar
				waiting={waiting}
				needsLabel={needsTabLabel(waiting)}
				accessory={
					accessory && !onRuns ? <AccessoryBar {...accessory} /> : undefined
				}
			/>
		</>
	);
}
