import type { AnyMessage, Stream } from "@agentclientprotocol/sdk";

export type SessionConfig = {
	model?: string;
	effort?: string;
};

type Id = string | number | null;
type Response = { id: Id; result?: unknown; error?: { message: string } };

type Option = {
	id: string;
	category: string | null;
	current: unknown;
	values: string[];
};

const OPENS = new Set(["session/new", "session/load", "session/resume"]);

const isRequest = (
	message: AnyMessage,
): message is AnyMessage & { id: Id; method: string; params?: unknown } =>
	"method" in message && "id" in message;

const isResponse = (message: AnyMessage): message is AnyMessage & Response =>
	!("method" in message) && "id" in message;

function valuesOf(option: { options?: unknown }): string[] {
	const list = Array.isArray(option.options) ? option.options : [];
	return list.flatMap((entry: { value?: unknown; options?: unknown }) =>
		typeof entry?.value === "string"
			? [entry.value]
			: Array.isArray(entry?.options)
				? valuesOf(entry)
				: [],
	);
}

function optionsOf(result: unknown): Option[] {
	const list = (result as { configOptions?: unknown } | null)?.configOptions;
	return (Array.isArray(list) ? list : []).map(
		(o: {
			id: string;
			category?: string | null;
			currentValue?: unknown;
			options?: unknown;
		}) => ({
			id: o.id,
			category: o.category ?? null,
			current: o.currentValue,
			values: valuesOf(o),
		}),
	);
}

export function withSessionConfig(
	inner: Stream,
	config: SessionConfig,
	label: string,
): Stream {
	const opening = new Map<Id, { method: string; sessionId?: string }>();
	const offered = new Map<string, { method: string; options: Option[] }>();
	const configured = new Set<string>();
	const waiting = new Map<string, (response: Response) => void>();
	const writer = inner.writable.getWriter();
	let next = 0;
	let inject: (message: AnyMessage) => void = () => {};

	const readable = new ReadableStream<AnyMessage>({
		start(controller) {
			inject = (message) => controller.enqueue(message);
			const reader = inner.readable.getReader();
			void (async () => {
				try {
					for (;;) {
						const { value, done } = await reader.read();
						if (done) break;
						if (isResponse(value)) {
							const own =
								typeof value.id === "string"
									? waiting.get(value.id)
									: undefined;
							if (own) {
								waiting.delete(value.id as string);
								own(value);
								continue;
							}
							const open = opening.get(value.id);
							if (open) {
								opening.delete(value.id);
								const sessionId =
									(value.result as { sessionId?: string } | undefined)
										?.sessionId ?? open.sessionId;
								if (sessionId && value.result !== undefined) {
									offered.set(sessionId, {
										method: open.method,
										options: optionsOf(value.result),
									});
								}
							}
						}
						controller.enqueue(value);
					}
					controller.close();
				} catch (error) {
					controller.error(error);
				}
			})();
		},
	});

	async function setOption(
		sessionId: string,
		option: Option,
		value: string,
	): Promise<string | null> {
		if (option.current === value) return null;
		const id = `nightshift-config-${++next}`;
		const answer = new Promise<Response>((resolve) => waiting.set(id, resolve));
		await writer.write({
			jsonrpc: "2.0",
			id,
			method: "session/set_config_option",
			params: { sessionId, configId: option.id, value },
		});
		const response = await answer;
		return response.error
			? response.error.message.replace(/^Invalid params:\s*/, "")
			: null;
	}

	async function configure(sessionId: string): Promise<string | null> {
		const offer = offered.get(sessionId);
		const find = (category: string) =>
			offer?.options.find((o) => o.category === category);
		if (config.model) {
			const option = find("model");
			if (option) {
				const refused = await setOption(sessionId, option, config.model);
				if (refused) {
					return `${label} did not take the model ${config.model}: ${refused}`;
				}
			} else if (offer?.method === "session/new") {
				return `${label} does not let Night Shift choose the model. Set the model to default, and choose it in ${label}.`;
			}
		}
		const effort = find("thought_level");
		if (config.effort && effort?.values.includes(config.effort)) {
			await setOption(sessionId, effort, config.effort);
		}
		return null;
	}

	const writable = new WritableStream<AnyMessage>({
		async write(message) {
			if (isRequest(message) && OPENS.has(message.method)) {
				const sessionId = (message.params as { sessionId?: string } | null)
					?.sessionId;
				opening.set(message.id, {
					method: message.method,
					...(sessionId ? { sessionId } : {}),
				});
			}
			if (isRequest(message) && message.method === "session/prompt") {
				const sessionId = (message.params as { sessionId?: string } | null)
					?.sessionId;
				if (sessionId && !configured.has(sessionId)) {
					configured.add(sessionId);
					const refusal = await configure(sessionId);
					if (refusal) {
						inject({
							jsonrpc: "2.0",
							id: message.id,
							error: { code: -32602, message: refusal },
						});
						return;
					}
				}
			}
			await writer.write(message);
		},
		close: () => writer.close(),
		abort: (reason) => writer.abort(reason),
	});

	return { readable, writable };
}
