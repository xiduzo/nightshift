import type { ApiOutputs } from "../api";

export type Project = ApiOutputs["projects"]["list"][number];
export type ProjectCheck = ApiOutputs["projects"]["check"];
export type GitInstall = ApiOutputs["projects"]["installGit"];
