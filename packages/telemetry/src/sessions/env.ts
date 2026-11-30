import { ATTR, stepTraceparent } from "../conventions";
import type { ExportTarget } from "../otlp";

export function headersVariable(
	headers: Readonly<Record<string, string>>,
): string {
	return Object.entries(headers)
		.map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
		.join(",");
}

function resourceVariable(attributes: Record<string, string>): string {
	return Object.entries(attributes)
		.map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
		.join(",");
}

type Session = { runId: string; stepId: string; deviceId: string };

function sessionResource(session: Session): string {
	return resourceVariable({
		[ATTR.runId]: session.runId,
		[ATTR.stepId]: session.stepId,
		[ATTR.deviceId]: session.deviceId,
	});
}

export function claudeCodeEnv(
	target: ExportTarget,
	session: Session,
): Record<string, string> {
	const headers = headersVariable(target.headers);
	return {
		CLAUDE_CODE_ENABLE_TELEMETRY: "1",
		OTEL_METRICS_EXPORTER: "otlp",
		OTEL_LOGS_EXPORTER: "otlp",
		CLAUDE_CODE_ENHANCED_TELEMETRY_BETA: "1",
		OTEL_TRACES_EXPORTER: "otlp",
		OTEL_EXPORTER_OTLP_PROTOCOL: target.protocol,
		OTEL_EXPORTER_OTLP_ENDPOINT: target.endpoint.replace(/\/+$/, ""),
		...(headers ? { OTEL_EXPORTER_OTLP_HEADERS: headers } : {}),
		OTEL_RESOURCE_ATTRIBUTES: sessionResource(session),
		TRACEPARENT: stepTraceparent(session.runId, session.stepId),
		OTEL_LOG_USER_PROMPTS: "0",
		OTEL_LOG_ASSISTANT_RESPONSES: "0",
		OTEL_LOG_TOOL_DETAILS: "0",
		OTEL_LOG_TOOL_CONTENT: "0",
	};
}

const CODEX_PROTOCOL = { "http/protobuf": "binary", "http/json": "json" };

export function codexSession(
	target: ExportTarget,
	session: Session,
): { env: Record<string, string>; config: Record<string, string> } {
	const headers = headersVariable(target.headers);
	const base = target.endpoint.replace(/\/+$/, "");
	const protocol = CODEX_PROTOCOL[target.protocol];
	const exporter = (path: string) =>
		`{ otlp-http = { endpoint = ${JSON.stringify(`${base}${path}`)}, protocol = "${protocol}" } }`;
	return {
		env: {
			...(headers ? { OTEL_EXPORTER_OTLP_HEADERS: headers } : {}),
			OTEL_RESOURCE_ATTRIBUTES: sessionResource(session),
			TRACEPARENT: stepTraceparent(session.runId, session.stepId),
		},
		config: {
			"otel.environment": '"nightshift"',
			"otel.log_user_prompt": "false",
			"otel.exporter": exporter("/v1/logs"),
			"otel.trace_exporter": exporter("/v1/traces"),
			"otel.metrics_exporter": exporter("/v1/metrics"),
		},
	};
}
