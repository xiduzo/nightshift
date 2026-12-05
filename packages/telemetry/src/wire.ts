import type { Database } from "@nightshift/db";
import type {
	Engine,
	LandedFact,
	RunTrace,
	UsageMoment,
} from "@nightshift/engine";
import type {
	ConnectionStore,
	SettingsStore,
	TelemetryProtocol,
} from "@nightshift/engine/settings";
import type { Counter, Histogram } from "@opentelemetry/api";
import {
	innerSpanIdOf,
	laterSpanIdOf,
	runSpanIdOf,
	stepSpanIdOf,
	traceIdOf,
} from "./conventions";
import {
	type ExportSinks,
	type ExportTarget,
	meterOf,
	otlpSinks,
	type RunningExport,
	startExport,
} from "./otlp";
import { traceRequests } from "./requests";
import {
	assertConforms,
	INSTRUMENTS,
	type InstrumentName,
	type RunRecord,
	recordsOf,
	type SpanKey,
} from "./runs";
import { claudeCodeEnv, codexSession } from "./sessions";
import type { UsageSnapshot } from "./usage";
import { createUsage, parseUsageEvent, sampleUsageEvent } from "./usage";

type ReadTrace = (runId: string, stepId?: string) => Promise<RunTrace | null>;

type RunProjection = {
	take(facts: readonly LandedFact[], read: ReadTrace): Promise<void>;
};

function tracesOf(engine: Pick<Engine, "runTrace">): ReadTrace {
	const traces = new Map<string, Promise<RunTrace | null>>();
	return (runId, stepId) => {
		const key = `${runId}\n${stepId ?? ""}`;
		const known = traces.get(key);
		if (known) return known;
		const trace = engine.runTrace(runId, stepId);
		traces.set(key, trace);
		return trace;
	};
}

function projectRuns(deps: {
	running: RunningExport;
	deviceId: string;
}): RunProjection {
	const { running, deviceId } = deps;
	const meter = meterOf(running);
	const instruments = {} as Record<InstrumentName, Counter | Histogram>;
	for (const [key, made] of Object.entries(INSTRUMENTS)) {
		const options = { unit: made.metric.unit, description: made.description };
		instruments[key as InstrumentName] =
			made.kind === "histogram"
				? meter.createHistogram(made.metric.name, options)
				: meter.createCounter(made.metric.name, options);
	}

	function spanIdOf(key: SpanKey): string {
		switch (key.of) {
			case "run":
				return runSpanIdOf(key.runId);
			case "step":
				return stepSpanIdOf(key.stepId);
			case "later":
				return laterSpanIdOf(key.id, key.seq);
			case "inner":
				return innerSpanIdOf(key.stepId, key.what, key.from);
		}
	}

	function write(record: RunRecord): void {
		if (record.kind === "point") {
			const instrument = instruments[record.instrument];
			if (INSTRUMENTS[record.instrument].kind === "histogram") {
				(instrument as Histogram).record(record.value, record.attributes);
			} else {
				(instrument as Counter).add(record.value, record.attributes);
			}
			return;
		}
		running.writeSpan({
			name: record.name,
			traceId: traceIdOf(record.runId),
			spanId: spanIdOf(record.span),
			parentSpanId: record.parent ? spanIdOf(record.parent) : null,
			from: record.from,
			to: record.to,
			attributes: record.attributes,
			...("error" in record ? { error: record.error } : {}),
		});
	}

	return {
		async take(facts, read) {
			for (const fact of facts) {
				if (
					fact.kind !== "step-ended" &&
					fact.kind !== "run-ended" &&
					fact.kind !== "scored"
				) {
					continue;
				}
				const run = await read(
					fact.runId,
					fact.kind === "step-ended" ? fact.stepId : undefined,
				);
				if (!run) continue;
				for (const record of recordsOf(run, fact, deviceId)) write(record);
			}
		},
	};
}

export type Telemetry = {
	sessionEnv(session: { harness: string; runId: string; stepId: string }): {
		env: Record<string, string>;
		values: string[];
		config?: Record<string, string>;
	};
	follow(
		engine: Pick<Engine, "onLandedFacts" | "runTrace"> & {
			usageAllowed?: () => Promise<boolean>;
		},
	): void;
	stop(): Promise<void>;
	note(moment: UsageMoment): void;
	outbox(): Promise<{ waiting: unknown[]; lastSent: unknown[] }>;
	catalog(): { events: { name: string; attributes: string[] }[] };
	resetId(): Promise<{ ok: true }>;
};

function otelProtocol(raw: string | undefined): TelemetryProtocol | null {
	const value = (raw ?? "").trim();
	if (value === "" || value === "http/protobuf") return "http/protobuf";
	if (value === "http/json") return "http/json";
	return null;
}

function otelHeaders(raw: string | undefined): Record<string, string> {
	const headers: Record<string, string> = {};
	if (!raw) return headers;
	for (const part of raw.split(",")) {
		const eq = part.indexOf("=");
		if (eq <= 0) continue;
		const name = part.slice(0, eq).trim();
		if (!name) continue;
		try {
			headers[name] = decodeURIComponent(part.slice(eq + 1).trim());
		} catch {
			headers[name] = part.slice(eq + 1).trim();
		}
	}
	return headers;
}

type Wanted =
	| { on: false }
	| { on: true; target: ExportTarget; values: string[] };

export async function createTelemetry(deps: {
	deviceId: string;
	settings: Pick<SettingsStore, "current" | "onChange">;
	secrets: Pick<ConnectionStore, "expandEnv" | "onSecretsChange">;
	sinks?: (target: ExportTarget) => ExportSinks;
	metricIntervalMs?: number;
	db: Database;
	usageSnapshot?: () => Promise<UsageSnapshot | null>;
}): Promise<Telemetry> {
	const sinks = deps.sinks ?? otlpSinks;
	let unfollow = () => {};
	let current: {
		key: string;
		target: ExportTarget;
		values: string[];
		running: RunningExport;
		projection: RunProjection;
		untraceRequests: () => void;
	} | null = null;
	let queue: Promise<void> = Promise.resolve();
	const enqueue = (work: () => Promise<void>) => {
		const next = queue.then(work).catch((error: unknown) => {
			console.warn("[telemetry] the export to monitoring failed:", error);
		});
		queue = next;
		return next;
	};

	async function wanted(): Promise<Wanted> {
		if (process.env.OTEL_SDK_DISABLED === "true") return { on: false };
		const s = deps.settings.current();
		if (!s.telemetry) return { on: false };
		const saved = s.telemetryEndpoint.trim();
		if (saved !== "") {
			const headers = await deps.secrets.expandEnv(s.telemetryHeaders);
			if (!headers.ok) {
				console.warn(
					`[telemetry] the export to monitoring stays off: its headers need the secrets ${headers.missing.join(", ")}.`,
				);
				return { on: false };
			}
			return {
				on: true,
				target: {
					endpoint: saved,
					protocol: s.telemetryProtocol,
					headers: headers.env,
				},
				values: headers.values,
			};
		}
		const endpoint = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? "").trim();
		const protocol = otelProtocol(process.env.OTEL_EXPORTER_OTLP_PROTOCOL);
		if (endpoint === "" || !protocol) return { on: false };
		const headers = otelHeaders(process.env.OTEL_EXPORTER_OTLP_HEADERS);
		return {
			on: true,
			target: { endpoint, protocol, headers },
			values: Object.values(headers),
		};
	}

	async function apply(): Promise<void> {
		const next = await wanted();
		const key = next.on ? JSON.stringify(next.target) : "";
		if ((current?.key ?? "") === key) return;
		const before = current;
		current = null;
		before?.untraceRequests();
		await before?.running.shutdown();
		if (!next.on) return;
		const running = startExport(sinks(next.target), {
			deviceId: deps.deviceId,
			metricIntervalMs: deps.metricIntervalMs,
		});
		current = {
			key,
			target: next.target,
			values: next.values,
			running,
			projection: projectRuns({
				running,
				deviceId: deps.deviceId,
			}),
			untraceRequests: traceRequests(running.tracerProvider),
		};
	}

	parseUsageEvent(sampleUsageEvent());
	assertConforms({ spans: [], metrics: [] });

	const usage = createUsage({
		db: deps.db,
		settings: deps.settings,
		snapshot: deps.usageSnapshot,
	});

	const reapply = () => void enqueue(apply);
	const offSettings = deps.settings.onChange(reapply);
	const offSecrets = deps.secrets.onSecretsChange(reapply);
	await enqueue(apply);

	return {
		sessionEnv(session) {
			if (!current) return { env: {}, values: [] };
			const ids = {
				runId: session.runId,
				stepId: session.stepId,
				deviceId: deps.deviceId,
			};
			switch (session.harness) {
				case "claude-code":
					return {
						env: claudeCodeEnv(current.target, ids),
						values: current.values,
					};
				case "codex":
					return {
						...codexSession(current.target, ids),
						values: current.values,
					};
				default:
					return { env: {}, values: [] };
			}
		},
		follow(next) {
			unfollow();
			usage.follow(next);
			unfollow = next.onLandedFacts(
				(facts: readonly LandedFact[]) => {
					const read = tracesOf(next);
					void usage.take(facts, read);
					if (!current) return;
					void enqueue(async () => {
						await current?.projection.take(facts, read);
					});
				},
				{ only: deps.deviceId },
			);
		},
		async stop() {
			offSettings();
			offSecrets();
			unfollow();
			await usage.stop();
			await queue;
			const before = current;
			current = null;
			before?.untraceRequests();
			await before?.running.shutdown();
		},
		note: (moment) => usage.note(moment),
		outbox: () => usage.outbox(),
		catalog: () => usage.catalog(),
		resetId: () => usage.resetId(),
	};
}
