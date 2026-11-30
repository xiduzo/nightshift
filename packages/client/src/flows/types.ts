import type { ApiOutputs } from "../api";

export type FlowListItem = ApiOutputs["flows"]["list"][number];
export type LoadedFlow = ApiOutputs["flows"]["get"];
export type FlowRevisionItem = ApiOutputs["flows"]["revisions"][number];
export type FlowRevisionView = ApiOutputs["flows"]["revision"];
