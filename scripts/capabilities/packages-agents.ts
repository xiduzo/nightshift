import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_AGENTS: Record<string, Place> = {
	assistant: "assistant",
	decider: "decider",
	"decider-providers": M,
	doctor: M,
	"harness-drivers": M,
	knowledge: "knowledge",
	loopback: M,
	port: M,
	pricing: M,
	session: M,
	tools: M,
};
