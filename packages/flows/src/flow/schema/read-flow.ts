import { FLOW_VERSION, type Flow, flowSchema } from "./flow";

export const OLDER_FLOW = "An older version of Night Shift made this flow.";

export const NEWER_FLOW =
	"A newer version of Night Shift made this flow. Update Night Shift to use it.";

export type ReadFlowIssue = { path: string; message: string };

export type ReadFlow =
	| { flow: Flow }
	| {
			flow: null;
			why: "older" | "newer" | "invalid";
			issues: readonly ReadFlowIssue[];
	  };

export function readFlow(json: unknown): ReadFlow {
	const version =
		typeof json === "object" && json !== null && "version" in json
			? json.version
			: undefined;
	if (typeof version === "number" && version < FLOW_VERSION) {
		return unread("older", [{ path: "", message: OLDER_FLOW }]);
	}
	if (typeof version === "number" && version > FLOW_VERSION) {
		return unread("newer", [{ path: "", message: NEWER_FLOW }]);
	}
	const parsed = flowSchema.safeParse(json);
	if (parsed.success) return { flow: parsed.data };
	return unread(
		"invalid",
		parsed.error.issues.map((issue) => ({
			path: issue.path.map(String).join("."),
			message: issue.message,
		})),
	);
}

function unread(
	why: "older" | "newer" | "invalid",
	issues: readonly ReadFlowIssue[],
): ReadFlow {
	return { flow: null, why, issues };
}
