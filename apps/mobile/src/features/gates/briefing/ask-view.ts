import { type OpenGate, webPathOf } from "@nightshift/client";
import type { AskAttachment, AskForm, JsonValue } from "@nightshift/flows";
import { isRecord } from "@nightshift/flows";

export function askWebUrl(
	address: string,
	gate: Pick<OpenGate, "runId" | "stepId">,
): string {
	return `${address}${webPathOf({ to: "gate", runId: gate.runId, stepId: gate.stepId })}`;
}

export function askImageUrl(
	address: string,
	runId: string,
	attachment: AskAttachment,
	walkedHere: boolean,
): string | null {
	const { artifactId, mediaType } = attachment;
	if (!walkedHere || artifactId === undefined) return null;
	if (!(mediaType ?? "").startsWith("image/")) return null;
	return `${address}/api/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifactId)}`;
}

export function askSentSummary(
	form: AskForm,
	data: JsonValue | undefined,
): string {
	const { choices } = form;
	if (choices && isRecord(data)) {
		const chosen = data[choices.field];
		const names = Array.isArray(chosen) ? chosen : [chosen];
		const labels = choices.items
			.filter((item) => names.includes(item.name))
			.map((item) => item.label);
		if (labels.length > 0) return labels.join(", ");
	}
	return "Your answers";
}
