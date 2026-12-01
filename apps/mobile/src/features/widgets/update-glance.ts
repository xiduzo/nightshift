import type { GlanceSnapshot } from "@nightshift/client";

import { homeWidgetProps } from "./glance-props";
import { showOnHomeScreen } from "./home-widget";

const MISSING_NATIVE_MODULE = "Cannot find native module";

let last: string | null = null;

function missingNativeModule(error: unknown): boolean {
	return (
		error instanceof Error && error.message.startsWith(MISSING_NATIVE_MODULE)
	);
}

export function updateGlance(snapshot: GlanceSnapshot | null): void {
	const props = homeWidgetProps(snapshot);
	const text = JSON.stringify(props);
	if (text === last) return;
	try {
		showOnHomeScreen(props);
		last = text;
	} catch (error) {
		if (missingNativeModule(error)) return;
		console.error("[widgets] the home screen widget did not update", error);
	}
}
