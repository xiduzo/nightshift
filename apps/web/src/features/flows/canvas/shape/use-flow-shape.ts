import { type Flow, onlyMoved } from "@nightshift/flows";
import { useRef } from "react";

export function useFlowShape(flow: Flow): Flow {
	const kept = useRef(flow);
	if (!onlyMoved(kept.current, flow)) kept.current = flow;
	return kept.current;
}
