import type { FitViewOptions } from "@xyflow/react";

export const FIT_VIEW = { maxZoom: 1, padding: 0.15 } satisfies FitViewOptions;

const MIN_VISIBLE_PX = 360;

const GAP_PX = 24;

export function fitViewOptions(
	canvasWidth: number,
	coveredRight: number,
): FitViewOptions {
	if (coveredRight <= 0 || canvasWidth - coveredRight < MIN_VISIBLE_PX)
		return FIT_VIEW;
	return {
		maxZoom: 1,
		padding: {
			top: "15%",
			bottom: "15%",
			left: "10%",
			right: `${coveredRight + GAP_PX}px`,
		},
	};
}
