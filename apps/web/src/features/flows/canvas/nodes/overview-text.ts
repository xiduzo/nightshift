import { type ReactFlowState, useStore } from "@xyflow/react";

const OVERVIEW_ZOOM = 0.55;
const OVERVIEW_TEXT = 14;
const OVERVIEW_TEXT_MAX = 44;

function overviewZoom(state: ReactFlowState): number | null {
	const zoom = state.transform[2];
	return zoom < OVERVIEW_ZOOM
		? Math.max(0.05, Math.round(zoom * 20) / 20)
		: null;
}

export function useOverviewText(max = OVERVIEW_TEXT_MAX): number {
	const overview = useStore(overviewZoom);
	return overview ? Math.min(OVERVIEW_TEXT / overview, max) : 0;
}
