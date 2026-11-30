import type { ApiOutputs } from "../../api";

export type OpenGate = ApiOutputs["gates"]["list"][number];
export type GateChoice = OpenGate["choices"][number];

export type AnsweredGate = ApiOutputs["gates"]["answered"][number];
