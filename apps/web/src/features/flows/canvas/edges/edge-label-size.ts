export const EDGE_LABEL = {
	height: 20,
	fontSize: 11,
	paddingX: 8,
	border: 1,
	charWidth: 0.61,
};

export function edgeLabelSize(text: string): { width: number; height: number } {
	const sides = 2 * (EDGE_LABEL.paddingX + EDGE_LABEL.border);
	return {
		width: Math.ceil(
			text.length * EDGE_LABEL.fontSize * EDGE_LABEL.charWidth + sides,
		),
		height: EDGE_LABEL.height,
	};
}
