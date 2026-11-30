import type { NodeChange } from "@xyflow/react";
import { useCallback, useState } from "react";

export type Measured = Record<string, { width: number; height: number }>;

export function useMeasured() {
	const [measured, setMeasured] = useState<Measured>({});
	const applyDimensions = useCallback((changes: NodeChange[]) => {
		const sized = changes.flatMap((change) =>
			change.type === "dimensions" && change.dimensions
				? [{ id: change.id, dimensions: change.dimensions }]
				: [],
		);
		if (sized.length === 0) return;
		setMeasured((current) => {
			const next = { ...current };
			for (const { id, dimensions } of sized) next[id] = dimensions;
			return next;
		});
	}, []);
	return [measured, applyDimensions] as const;
}
