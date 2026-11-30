export const PUSH_CATEGORY = {
	decide: "gate-decide",
	open: "gate-open",
	run: "run",
} as const;

export const PUSH_ANDROID_CHANNEL = { gates: "gates", runs: "runs" } as const;

export const PUSH_ACTION = { approve: "approve", reject: "reject" } as const;

export const PUSH_MESSAGE_KINDS = [
	"gate-opened",
	"run-finished",
	"run-failed",
	"device-wait",
	"schedule-missed",
	"gates-waiting",
	"flow-needs-a-look",
] as const;
export type PushMessageKind = (typeof PUSH_MESSAGE_KINDS)[number];

export type GateOption = {
	id: string;
	label: string;
};

export type PushData = {
	kind: PushMessageKind;
	key: string;
	spaceId: string | null;
	runId: string | null;
	stepId: string | null;
	projectId?: string | null;
	flowId?: string | null;
	count?: number | null;
	options?: GateOption[];
};

const KINDS = new Set<string>(PUSH_MESSAGE_KINDS);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
	return typeof value === "string" && value !== "" ? value : null;
}

export function pushDataOf(raw: unknown): PushData | null {
	if (!isRecord(raw)) return null;
	const kind = text(raw.kind);
	const key = text(raw.key);
	if (!kind || !KINDS.has(kind) || !key) return null;
	const data: PushData = {
		kind: kind as PushMessageKind,
		key,
		spaceId: text(raw.spaceId),
		runId: text(raw.runId),
		stepId: text(raw.stepId),
	};
	if (kind === "flow-needs-a-look") {
		data.projectId = text(raw.projectId);
		data.flowId = text(raw.flowId);
	}
	if (kind === "gates-waiting" && typeof raw.count === "number") {
		data.count = raw.count;
	}
	if (Array.isArray(raw.options)) {
		const options = raw.options.flatMap((option) => {
			if (!isRecord(option)) return [];
			const id = text(option.id);
			return id ? [{ id, label: text(option.label) ?? id }] : [];
		});
		if (options.length === 2) data.options = options;
	}
	return data;
}

export function withdrawData(key: string): { withdraw: string } {
	return { withdraw: key };
}

export function withdrawKeyOf(raw: unknown): string | null {
	return isRecord(raw) ? text(raw.withdraw) : null;
}
