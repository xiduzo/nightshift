import type { Place } from "../capabilities";
import { MECHANISM as M } from "./kinds";

export const PACKAGE_DB: Record<string, Place> = {
	client: M,
	"data-dir": M,
	migrate: M,
	schema: M,
};
