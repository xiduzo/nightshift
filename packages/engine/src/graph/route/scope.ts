import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import type { Scope } from "../../log";

export function scopeOf(config: LangGraphRunnableConfig): Scope | null {
	return (config.configurable?.scope as Scope | null | undefined) ?? null;
}
