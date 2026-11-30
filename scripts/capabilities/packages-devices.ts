import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_DEVICES: Record<string, Place> = {
	contract: M,
	exchange: M,
	devices: "devices",
	links: M,
	machine: M,
	peers: M,
	reach: M,
	relay: M,
	secrets: "secrets",
	work: M,
};
