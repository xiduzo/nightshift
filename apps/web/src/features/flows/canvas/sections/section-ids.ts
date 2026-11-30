import { sectionNodeId } from "../layout";

export { sectionNodeId };

const PREFIX = sectionNodeId("");

export function sectionIdOf(canvasId: string): string | undefined {
	return canvasId.startsWith(PREFIX)
		? canvasId.slice(PREFIX.length)
		: undefined;
}

const OUTSIDE_PREFIX = "outside:";

export function outsideNodeId(side: "in" | "out", end: string): string {
	return `${OUTSIDE_PREFIX}${side}:${end}`;
}

export function isOutsideId(canvasId: string): boolean {
	return canvasId.startsWith(OUTSIDE_PREFIX);
}
