import type { NodeSample } from "@nightshift/client";
import { createContext } from "react";

export const NodeSamplesContext = createContext<ReadonlyMap<
	string,
	NodeSample
> | null>(null);
