import {
	HostUnreachableError,
	OlderHostError,
	OtherVersionError,
} from "@nightshift/engine";
import { Refusal, type RefusalKind } from "@nightshift/refusal";
import { ORPCError } from "@orpc/client";
import {
	type HostClient,
	hostContract,
	hostVersionOf,
	keyRefusalSchema,
	refusalDataSchema,
	refusalOfCode,
} from "../contract";

export const NOT_PAIRED =
	"This computer is no longer paired with the Host of this Space. Choose Join a Host in Settings to pair it again.";

export const CALL_DEADLINE_MS = 2 * 60_000;

export const HOST_TOO_SLOW =
	"The computer that keeps this Space did not answer in time. Try again in a moment.";

export class NotPairedError extends Refusal {
	constructor(
		readonly hostId: string | null,
		options?: ErrorOptions,
	) {
		super("conflict", NOT_PAIRED, options);
		this.name = "NotPairedError";
	}
}

export function isNotPaired(error: unknown, hostId: string): boolean {
	return error instanceof NotPairedError && error.hostId === hostId;
}

export function refusingHost(error: unknown): string | null {
	if (!(error instanceof ORPCError)) return null;
	if (error.code !== "UNAUTHORIZED" && error.code !== "FORBIDDEN") return null;
	const named = keyRefusalSchema.safeParse(error.data);
	return named.success ? named.data.hostId : null;
}

export type CallOptions = {
	deadlineMs?: number;
	late?(): Error;
};

const KIND_OF_CODE: Record<string, RefusalKind> = {
	BAD_REQUEST: "invalid",
	FORBIDDEN: "forbidden",
	CONFLICT: "conflict",
};

export function fromHost(error: unknown): unknown {
	if (!(error instanceof ORPCError)) return error;
	if (error.code === "HOST_UNREACHABLE") {
		const refused = hostVersionOf(error.data);
		return refused
			? new OtherVersionError(refused.host)
			: new HostUnreachableError();
	}
	if (error.code === "NOT_FOUND" || error.status === 404) {
		return new OlderHostError({ cause: error });
	}
	const data = refusalDataSchema.safeParse(error.data);
	const code =
		error.code === "BAD_REQUEST" && data.success ? data.data.code : undefined;
	const kind =
		error.code === "BAD_REQUEST" && data.success
			? data.data.kind
			: KIND_OF_CODE[error.code];
	if (error.code === "UNAUTHORIZED" || kind === "signed-out") {
		return new NotPairedError(refusingHost(error), { cause: error });
	}
	if (kind) {
		return refusalOfCode(
			{ code, kind, message: error.message },
			{ cause: error },
		);
	}
	return new Error(`The Host answered ${error.code}.`, { cause: error });
}

type Procedure = (input: unknown, options?: unknown) => Promise<unknown>;

export function translated(client: HostClient): HostClient {
	const groups = client as unknown as Record<string, Record<string, Procedure>>;
	return Object.fromEntries(
		Object.entries(hostContract).map(([group, procedures]) => [
			group,
			Object.fromEntries(
				Object.keys(procedures).map((name) => [
					name,
					(input: unknown, options?: unknown) =>
						inWords(() => {
							const procedure = groups[group]?.[name];
							if (!procedure)
								throw new Error(`This Host has no ${group}.${name}.`);
							return procedure(input, options);
						}),
				]),
			),
		]),
	) as unknown as HostClient;
}

async function inWords(call: () => Promise<unknown>): Promise<unknown> {
	let value: unknown;
	try {
		value = await call();
	} catch (error) {
		throw fromHost(error);
	}
	return isStream(value) ? streamInWords(value) : value;
}

async function* streamInWords<T>(source: AsyncIterable<T>): AsyncGenerator<T> {
	try {
		yield* source;
	} catch (error) {
		throw fromHost(error);
	}
}

function isStream(value: unknown): value is AsyncIterable<unknown> {
	return (
		typeof value === "object" && value !== null && Symbol.asyncIterator in value
	);
}

export async function hostCall<T>(
	client: HostClient,
	use: (client: HostClient, signal: AbortSignal) => Promise<T>,
	options: CallOptions = {},
): Promise<T> {
	const late = new AbortController();
	let timer: Timer | undefined;
	const deadline = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			reject(options.late?.() ?? new Refusal("unavailable", HOST_TOO_SLOW));
			late.abort();
		}, options.deadlineMs ?? CALL_DEADLINE_MS);
		timer.unref?.();
	});
	try {
		return await Promise.race([use(client, late.signal), deadline]);
	} finally {
		clearTimeout(timer);
	}
}
