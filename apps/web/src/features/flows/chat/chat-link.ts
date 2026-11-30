import {
	type FlowMove,
	moveKindOf,
	nodeLadderLabel,
	type SpendSaving,
	savingKindOf,
} from "@nightshift/client";
import type { AgentEntryId, EntryMove, EntrySaving } from "@nightshift/flows";

export type ChatLink =
	| { kind: "open" }
	| { kind: "improve" }
	| { kind: "run"; runId: string; saving?: EntrySaving; move?: EntryMove };

export function linkEntry(link: ChatLink): AgentEntryId | undefined {
	if (link.kind === "open") return undefined;
	if (link.kind === "improve") return "flow.improve";
	if (link.move) return "flow.move";
	return link.saving ? "spend.saving" : "run.improve";
}

const RUN_PREFIX = "run:";
const SAVING_PREFIX = "save:";
const MOVE_PREFIX = "move:";

export function chatSearch(link: ChatLink): string {
	if (link.kind !== "run") return link.kind;
	if (link.move) {
		const { kind, step } = link.move;
		return `${MOVE_PREFIX}${kind}:${link.runId}${step ? `:${step}` : ""}`;
	}
	if (!link.saving) return `${RUN_PREFIX}${link.runId}`;
	const { kind, step } = link.saving;
	return `${SAVING_PREFIX}${kind}:${link.runId}${step ? `:${step}` : ""}`;
}

export function chatAboutRun(runId: string): string {
	return chatSearch({ kind: "run", runId });
}

export function chatAboutSaving(
	saving: Pick<SpendSaving, "kind" | "step" | "runId">,
): string {
	return chatSearch({
		kind: "run",
		runId: saving.runId,
		saving: {
			kind: saving.kind,
			...(saving.step ? { step: nodeLadderLabel(saving.step) } : {}),
		},
	});
}

export function chatAboutMove(move: {
	kind: FlowMove["kind"];
	runId: string;
	step?: string;
}): string {
	return chatSearch({
		kind: "run",
		runId: move.runId,
		move: { kind: move.kind, ...(move.step ? { step: move.step } : {}) },
	});
}

function kindRunStep(value: string): [string, string, string] {
	const [kind = "", run = "", ...rest] = value.split(":");
	return [kind, run.trim(), rest.join(":").trim()];
}

export function parseChatLink(value: unknown): ChatLink | undefined {
	if (value === "open") return { kind: "open" };
	if (value === "improve") return { kind: "improve" };
	if (typeof value !== "string") return undefined;
	if (value.startsWith(RUN_PREFIX)) {
		const runId = value.slice(RUN_PREFIX.length).trim();
		return runId ? { kind: "run", runId } : undefined;
	}
	if (value.startsWith(MOVE_PREFIX)) {
		const [kindText, runId, step] = kindRunStep(
			value.slice(MOVE_PREFIX.length),
		);
		const kind = moveKindOf(kindText);
		if (!kind || !runId) return undefined;
		return { kind: "run", runId, move: { kind, ...(step ? { step } : {}) } };
	}
	if (!value.startsWith(SAVING_PREFIX)) return undefined;
	const [kindText, runId, step] = kindRunStep(
		value.slice(SAVING_PREFIX.length),
	);
	const kind = savingKindOf(kindText);
	if (!kind || !runId) return undefined;
	return {
		kind: "run",
		runId,
		saving: { kind, ...(step ? { step } : {}) },
	};
}
