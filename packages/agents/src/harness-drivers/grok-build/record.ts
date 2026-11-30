import type { GROK_BUILD_MODELS } from "@tanstack/ai-grok-build";
import { GROK_BUILD_FACTS } from "../facts-table";
import type { HarnessAdapter } from "../harness-record";

const MODELS = [
	"grok-build",
	"grok-build-0.1",
	"composer-2.5",
] as const satisfies typeof GROK_BUILD_MODELS;

export const GROK_BUILD_ADAPTER: HarnessAdapter = {
	...GROK_BUILD_FACTS,
	models: MODELS,
};
