import { createContext } from "react";

export const OpenFlowContext = createContext<((name: string) => void) | null>(
	null,
);

export const EnterSubflowContext = createContext<
	((nodeId: string, flow: string) => void) | null
>(null);
