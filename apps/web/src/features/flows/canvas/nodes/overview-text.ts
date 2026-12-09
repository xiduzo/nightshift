import { type ReactFlowState, useStore, useStoreApi } from "@xyflow/react";
import { useLayoutEffect } from "react";

const OVERVIEW_ZOOM = 0.55;
const ZOOM_VARIABLE = "--overview-zoom";

function inOverview(state: ReactFlowState): boolean {
	return state.transform[2] < OVERVIEW_ZOOM;
}

function textZoom(zoom: number): string {
	return String(Math.max(0.05, Math.round(zoom * 20) / 20));
}

export function useOverview(): boolean {
	return useStore(inOverview);
}

export function useOverviewZoom(): void {
	const store = useStoreApi();
	useLayoutEffect(() => {
		let written: string | null = null;
		const write = (state: ReactFlowState) => {
			const value = textZoom(state.transform[2]);
			if (value === written || !state.domNode) return;
			written = value;
			state.domNode.style.setProperty(ZOOM_VARIABLE, value);
		};
		write(store.getState());
		return store.subscribe(write);
	}, [store]);
}
