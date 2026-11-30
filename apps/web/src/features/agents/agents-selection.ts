import type { HarnessRowName } from "@/shared/api";
import { isHarnessName } from "./catalog";

export type Selection =
	| { kind: "profile"; id: string }
	| { kind: "new-profile" }
	| { kind: "new-model-profile" }
	| { kind: "harness"; name: HarnessRowName }
	| { kind: "tool"; name: string }
	| { kind: "cli"; name: string }
	| { kind: "device"; id: string };

export function parseItem(item: string | undefined): Selection | null {
	if (!item) return null;
	const colon = item.indexOf(":");
	const kind = colon === -1 ? item : item.slice(0, colon);
	const name = colon === -1 ? "" : item.slice(colon + 1);
	switch (kind) {
		case "profile":
		case "device":
			return name ? { kind, id: name } : null;
		case "harness":
			return isHarnessName(name) ? { kind, name } : null;
		case "tool":
		case "cli":
			return name ? { kind, name } : null;
		case "new-profile":
		case "new-model-profile":
			return { kind };
		default:
			return null;
	}
}

export type AgentsPartName = "profiles" | "models" | "harnesses" | "tools";

export function agentsPartOfItem(item: string | undefined): AgentsPartName {
	switch (parseItem(item)?.kind) {
		case "new-model-profile":
			return "models";
		case "harness":
			return "harnesses";
		case "tool":
		case "cli":
			return "tools";
		default:
			return "profiles";
	}
}

export function itemOf(selection: Selection): string {
	if ("id" in selection) return `${selection.kind}:${selection.id}`;
	return "name" in selection
		? `${selection.kind}:${selection.name}`
		: selection.kind;
}
