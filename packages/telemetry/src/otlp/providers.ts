import { arch, type } from "node:os";
import type { TelemetryProtocol } from "@nightshift/engine/settings";
import {
	type Attributes,
	ROOT_CONTEXT,
	SpanStatusCode,
	TraceFlags,
	trace,
} from "@opentelemetry/api";
import { OTLPMetricExporter as JsonMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPMetricExporter as ProtoMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { OTLPTraceExporter as JsonTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPTraceExporter as ProtoTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
	MeterProvider,
	PeriodicExportingMetricReader,
	type PushMetricExporter,
} from "@opentelemetry/sdk-metrics";
import {
	BatchSpanProcessor,
	type IdGenerator,
	RandomIdGenerator,
	type SpanExporter,
	TracerProvider,
} from "@opentelemetry/sdk-trace";

import { ATTR, SCOPE_NAME, SERVICE_NAME } from "../conventions";

export type ExportTarget = {
	endpoint: string;
	protocol: TelemetryProtocol;
	headers: Readonly<Record<string, string>>;
};

class NextIds implements IdGenerator {
	traceId: string | null = null;
	spanId: string | null = null;
	readonly #random = new RandomIdGenerator();
	generateTraceId(): string {
		return this.traceId ?? this.#random.generateTraceId();
	}
	generateSpanId(): string {
		return this.spanId ?? this.#random.generateSpanId();
	}
}

export type SpanInput = {
	name: string;
	traceId: string;
	spanId: string;
	parentSpanId: string | null;
	from: number;
	to: number;
	attributes: Attributes;
	error?: string | null;
};

export type RunningExport = {
	meterProvider: MeterProvider;
	tracerProvider: TracerProvider;
	writeSpan(span: SpanInput): void;
	flush(): Promise<void>;
	shutdown(): Promise<void>;
};

export type ExportSinks = { spans: SpanExporter; metrics: PushMetricExporter };

export function otlpSinks(target: ExportTarget): ExportSinks {
	const base = target.endpoint.replace(/\/+$/, "");
	const headers = { ...target.headers };
	const traces = { url: `${base}/v1/traces`, headers };
	const metrics = { url: `${base}/v1/metrics`, headers };
	return target.protocol === "http/json"
		? {
				spans: new JsonTraceExporter(traces),
				metrics: new JsonMetricExporter(metrics),
			}
		: {
				spans: new ProtoTraceExporter(traces),
				metrics: new ProtoMetricExporter(metrics),
			};
}

function resourcePairs(raw: string | undefined): Record<string, string> {
	const pairs: Record<string, string> = {};
	if (!raw) return pairs;
	for (const part of raw.split(",")) {
		const eq = part.indexOf("=");
		if (eq <= 0) continue;
		const key = part.slice(0, eq).trim();
		if (!key) continue;
		try {
			pairs[key] = decodeURIComponent(part.slice(eq + 1).trim());
		} catch {
			pairs[key] = part.slice(eq + 1).trim();
		}
	}
	return pairs;
}

export function osType(): string {
	switch (type()) {
		case "Darwin":
			return "darwin";
		case "Linux":
			return "linux";
		case "Windows_NT":
			return "windows";
		default:
			return type().toLowerCase();
	}
}

export function hostArch(): string {
	switch (arch()) {
		case "x64":
			return "amd64";
		case "ia32":
			return "x86";
		case "arm":
			return "arm32";
		default:
			return arch();
	}
}

export function resourceAttributes(deviceId: string): Attributes {
	const fromEnv = resourcePairs(process.env.OTEL_RESOURCE_ATTRIBUTES);
	const version = process.env.NIGHTSHIFT_VERSION?.trim() || "dev";
	const environment = fromEnv[ATTR.deploymentEnvironment] || "local";
	return {
		[ATTR.serviceName]: SERVICE_NAME,
		[ATTR.serviceInstance]: deviceId,
		[ATTR.serviceVersion]: version,
		[ATTR.osType]: osType(),
		[ATTR.hostArch]: hostArch(),
		[ATTR.deploymentEnvironment]: environment,
		[ATTR.deviceId]: deviceId,
	};
}

export function startExport(
	sinks: ExportSinks,
	options: { deviceId: string; metricIntervalMs?: number },
): RunningExport {
	const resource = resourceFromAttributes(resourceAttributes(options.deviceId));
	const ids = new NextIds();
	const tracerProvider = new TracerProvider({
		resource,
		idGenerator: ids,
		spanProcessors: [new BatchSpanProcessor({ exporter: sinks.spans })],
	});
	const meterProvider = new MeterProvider({
		resource,
		readers: [
			new PeriodicExportingMetricReader({
				exporter: sinks.metrics,
				exportIntervalMillis: options.metricIntervalMs ?? 60_000,
			}),
		],
	});
	const tracer = tracerProvider.getTracer(SCOPE_NAME);
	return {
		meterProvider,
		tracerProvider,
		writeSpan(span) {
			ids.traceId = span.traceId;
			ids.spanId = span.spanId;
			try {
				const context =
					span.parentSpanId === null
						? ROOT_CONTEXT
						: trace.setSpanContext(ROOT_CONTEXT, {
								traceId: span.traceId,
								spanId: span.parentSpanId,
								traceFlags: TraceFlags.SAMPLED,
								isRemote: true,
							});
				const started = tracer.startSpan(
					span.name,
					{ startTime: span.from, attributes: span.attributes },
					context,
				);
				if (span.error) {
					started.setStatus({
						code: SpanStatusCode.ERROR,
						message: span.error,
					});
				}
				started.end(Math.max(span.to, span.from));
			} finally {
				ids.traceId = null;
				ids.spanId = null;
			}
		},
		async flush() {
			await Promise.all([
				tracerProvider.forceFlush(),
				meterProvider.forceFlush(),
			]);
		},
		async shutdown() {
			await Promise.allSettled([
				tracerProvider.shutdown(),
				meterProvider.shutdown(),
			]);
		},
	};
}

export const meterOf = (running: RunningExport) =>
	running.meterProvider.getMeter(SCOPE_NAME);
