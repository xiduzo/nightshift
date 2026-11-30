import { type PushData, routeOf } from "@nightshift/client";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui-native/components/ui/alert";
import { usePathname } from "expo-router";
import {
	BellRing,
	CalendarX,
	CircleCheck,
	CircleX,
	Hand,
	type LucideIcon,
	MonitorSmartphone,
	TriangleAlert,
} from "lucide-react-native";
import { useEffect } from "react";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TONE_CLASS, type Tone } from "@/shared/tone";
import { hideBanner, setInFrontPlace, useBanner } from "./in-front";
import { openPhoneRoute } from "./open-route";
import { showInFront } from "./push-data";

const SHOWN_MS = 6000;

const TAP = {
	gate: { hint: "Opens the Gate", text: "Tap to answer it." },
	run: { hint: "Opens the run", text: "Tap to open the run." },
	inbox: { hint: "Opens Needs you", text: "Tap to see what needs you." },
} as const;

const LOOK: Record<PushData["kind"], { icon: LucideIcon; tone: Tone | null }> =
	{
		"gate-opened": { icon: Hand, tone: "waiting" },
		"gates-waiting": { icon: Hand, tone: "waiting" },
		"run-finished": { icon: CircleCheck, tone: "finished" },
		"run-failed": { icon: CircleX, tone: "failed" },
		"device-wait": { icon: MonitorSmartphone, tone: "waiting" },
		"schedule-missed": { icon: CalendarX, tone: "failed" },
		"flow-needs-a-look": { icon: TriangleAlert, tone: "failed" },
	};

export function InFrontBanner() {
	const pathname = usePathname();
	const banner = useBanner();
	const insets = useSafeAreaInsets();

	useEffect(() => {
		setInFrontPlace({ pathname });
		if (banner && !showInFront(banner.data, { pathname })) hideBanner(banner);
	}, [pathname, banner]);

	useEffect(() => {
		if (!banner) return;
		const timer = setTimeout(() => hideBanner(banner), SHOWN_MS);
		return () => clearTimeout(timer);
	}, [banner]);

	if (!banner) return null;
	const route = routeOf(banner.data);
	const tap = TAP[route.to];
	const look = LOOK[banner.data.kind] ?? { icon: BellRing, tone: null };

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityHint={tap.hint}
			onPress={() => {
				hideBanner(banner);
				openPhoneRoute(route);
			}}
			className="absolute right-4 left-4 rounded-lg shadow-lg shadow-black/10 active:opacity-80"
			style={{ top: insets.top + 8 }}
		>
			<Alert
				icon={look.icon}
				iconClassName={look.tone ? TONE_CLASS[look.tone].text : undefined}
			>
				<AlertTitle>{banner.title}</AlertTitle>
				<AlertDescription>{tap.text}</AlertDescription>
			</Alert>
		</Pressable>
	);
}
