import type { GlanceSnapshot } from "@nightshift/client";

import { homeWidgetProps } from "./glance-props";
import { showOnHomeScreen } from "./home-widget";

let last: string | null = null;

export function updateGlance(snapshot: GlanceSnapshot | null): void {
	const props = homeWidgetProps(snapshot);
	const text = JSON.stringify(props);
	if (text === last) return;
	try {
		showOnHomeScreen(props);
		last = text;
	} catch {}
}
