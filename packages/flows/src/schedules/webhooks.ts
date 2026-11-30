import jsonata from "jsonata";
import type { FlowInputDef } from "../flow";
import type { JsonValue } from "../nodes";
import {
	isTruthy,
	renderTemplate,
	renderValue,
	ruleMessage,
	type TemplateContext,
	templateRefs,
} from "../template";
import type { Schedule } from "./schedules";

export const WEBHOOK_PATH = "/hooks";

export function webhookPath(projectId: string, scheduleId: string): string {
	return `${WEBHOOK_PATH}/${encodeURIComponent(projectId)}/${encodeURIComponent(scheduleId)}`;
}

export type WebhookEvent = {
	body: JsonValue;
	headers: Record<string, string>;
};

const SECRET_HEADERS = new Set([
	"authorization",
	"proxy-authorization",
	"cookie",
	"x-hub-signature",
	"x-hub-signature-256",
	"x-gitlab-token",
]);

export function webhookSecretName(secret: string): string | null {
	return (
		/^\$\{([A-Za-z_][A-Za-z0-9_]{0,127})\}$/.exec(secret.trim())?.[1] ?? null
	);
}

export function webhookEvent(
	headers: Iterable<[string, string]>,
	body: string,
): WebhookEvent {
	const kept: Record<string, string> = {};
	for (const [name, value] of headers) {
		const key = name.toLowerCase();
		if (!SECRET_HEADERS.has(key)) kept[key] = value;
	}
	return { body: parsedBody(kept["content-type"] ?? "", body), headers: kept };
}

function parsedBody(contentType: string, body: string): JsonValue {
	if (body.trim() === "") return null;
	if (contentType.includes("application/x-www-form-urlencoded")) {
		const form = new URLSearchParams(body);
		const payload = form.get("payload");
		if (payload !== null) return parsedJson(payload) ?? payload;
		return Object.fromEntries(form);
	}
	return parsedJson(body) ?? body;
}

function parsedJson(text: string): JsonValue | undefined {
	try {
		return JSON.parse(text) as JsonValue;
	} catch {
		return undefined;
	}
}

type Evaluated = { value: JsonValue | undefined } | { error: string };

async function evaluate(
	expression: string,
	event: WebhookEvent,
): Promise<Evaluated> {
	try {
		const value: unknown = await jsonata(expression).evaluate({ event });
		return { value: value as JsonValue | undefined };
	} catch (error) {
		return { error: ruleMessage(error) };
	}
}

export async function webhookHolds(
	schedule: Pick<Schedule, "webhook">,
	event: WebhookEvent,
): Promise<{ holds: boolean } | { error: string }> {
	const when = schedule.webhook?.when;
	if (when === undefined) return { holds: true };
	const result = await evaluate(when, event);
	if ("error" in result) return result;
	return { holds: isTruthy(result.value) };
}

export function keyText(value: JsonValue | undefined): string {
	if (value === undefined || value === null) return "";
	if (typeof value === "string") return value;
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
}

export async function webhookSignalKey(
	schedule: Pick<Schedule, "signal">,
	event: WebhookEvent,
): Promise<{ key: string | null } | { error: string }> {
	const key = schedule.signal?.key;
	if (key === undefined) return { key: null };
	const result = await evaluate(key, event);
	if ("error" in result) return result;
	return { key: keyText(result.value) };
}

export function webhookInputs(
	schedule: Pick<Schedule, "inputs">,
	inputs: readonly FlowInputDef[],
	event: WebhookEvent,
): Record<string, JsonValue> {
	const context: TemplateContext = {
		nodes: {},
		inputs: { event: event as unknown as JsonValue },
		run: {
			branch: "",
			base_branch: "",
			index: "",
			worktree: "",
			base_ref: "",
			due_at: "",
			flow: "",
		},
	};
	const types = new Map(inputs.map((input) => [input.name, input.type]));
	const rendered: Record<string, JsonValue> = {};
	for (const [name, value] of Object.entries(schedule.inputs)) {
		if (typeof value !== "string" || templateRefs(value).length === 0) {
			rendered[name] = value;
		} else if (types.get(name) === "json") {
			rendered[name] = renderValue(value, context);
		} else {
			rendered[name] = renderTemplate(value, context);
		}
	}
	return rendered;
}
