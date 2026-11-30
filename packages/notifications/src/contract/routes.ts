export type PushRoute =
	| { to: "gate"; runId: string; stepId: string }
	| { to: "run"; runId: string }
	| { to: "inbox" };

export function routeOf(data: {
	kind: string;
	runId: string | null;
	stepId: string | null;
}): PushRoute {
	if (
		(data.kind === "run-finished" ||
			data.kind === "run-failed" ||
			data.kind === "device-wait" ||
			data.kind === "flow-needs-a-look") &&
		data.runId
	) {
		return { to: "run", runId: data.runId };
	}
	if (data.kind === "gate-opened" && data.runId && data.stepId) {
		return { to: "gate", runId: data.runId, stepId: data.stepId };
	}
	return { to: "inbox" };
}

export function webPathOf(route: PushRoute): string {
	switch (route.to) {
		case "gate":
			return `/inbox?gate=${encodeURIComponent(route.stepId)}`;
		case "run":
			return `/runs/${encodeURIComponent(route.runId)}`;
		case "inbox":
			return "/inbox";
	}
}
