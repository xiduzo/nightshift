import {
	context,
	ProxyTracerProvider,
	type TracerProvider,
	trace,
} from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { ORPCInstrumentation } from "@orpc/otel";

const ORPC_SCOPE = "@orpc/otel";

function orpcOnly(provider: TracerProvider): TracerProvider {
	const none = new ProxyTracerProvider();
	return {
		getTracer: (name, version, options) =>
			name === ORPC_SCOPE
				? provider.getTracer(name, version, options)
				: none.getTracer(name, version, options),
	};
}

export function traceRequests(provider: TracerProvider): () => void {
	trace.disable();
	context.disable();
	trace.setGlobalTracerProvider(orpcOnly(provider));
	context.setGlobalContextManager(
		new AsyncLocalStorageContextManager().enable(),
	);
	const instrumentation = new ORPCInstrumentation({ enabled: false });
	instrumentation.enable();
	let on = true;
	return () => {
		if (!on) return;
		on = false;
		instrumentation.disable();
		trace.disable();
		context.disable();
	};
}
