import { readFile, rename, stat, utimes, writeFile } from "node:fs/promises";
import { asDate, now as timeNow } from "@nightshift/time";
import { calcPrice, updatePrices } from "@pydantic/genai-prices";
import type { AgentUsage, CostSource } from "../port";

export type { CostSource };

export type SettledCost =
	| { costUsd: number; costSource: CostSource }
	| { costUsd: null; costSource: null };

const UNKNOWN: SettledCost = { costUsd: null, costSource: null };

export function estimateCostUsd(
	usage: AgentUsage,
	model: string,
	options: { providerId?: string; at?: Date } = {},
): number | undefined {
	const result = calcPrice(
		{
			input_tokens: usage.inputTokens,
			output_tokens: usage.outputTokens,
			...(usage.cacheReadTokens !== undefined
				? { cache_read_tokens: usage.cacheReadTokens }
				: {}),
			...(usage.cacheWriteTokens !== undefined
				? { cache_write_tokens: usage.cacheWriteTokens }
				: {}),
			...(usage.cacheWrite1hTokens !== undefined
				? { cache_write_1h_tokens: usage.cacheWrite1hTokens }
				: {}),
		},
		model,
		{
			...(options.providerId ? { providerId: options.providerId } : {}),
			...(options.at ? { timestamp: options.at } : {}),
		},
	);
	return result ? result.total_price : undefined;
}

export function settleCost(
	usage: AgentUsage | null | undefined,
	model: string | null | undefined,
	options: { providerId?: string; at?: Date } = {},
): SettledCost {
	if (!usage) return UNKNOWN;
	if (usage.costUsd !== undefined) {
		return { costUsd: usage.costUsd, costSource: "reported" };
	}
	if (!model || usage.inputTokens + usage.outputTokens === 0) return UNKNOWN;
	const estimate = estimateCostUsd(usage, model, options);
	return estimate === undefined
		? UNKNOWN
		: { costUsd: estimate, costSource: "estimated" };
}

const DAY_MS = 24 * 60 * 60 * 1000;

type ProviderData = Parameters<
	Parameters<typeof updatePrices>[0]
>[0]["setProviderData"];

let hooks: { url: string; set: ProviderData } | undefined;

function priceHooks(): { url: string; set: ProviderData } {
	if (!hooks) {
		updatePrices(({ remoteDataUrl, setProviderData }) => {
			hooks = { url: remoteDataUrl, set: setProviderData };
		});
	}
	if (!hooks) throw new Error("genai-prices did not hand over its price data");
	return hooks;
}

function isPriceList(value: unknown): value is Parameters<ProviderData>[0] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every(
			(provider) =>
				typeof provider === "object" &&
				provider !== null &&
				typeof provider.id === "string" &&
				Array.isArray(provider.models),
		)
	);
}

export type PriceUpdates = {
	refresh(): Promise<void>;
	stop(): void;
};

export async function startPriceUpdates(options: {
	file: string;
	intervalMs?: number;
	fetch?: (url: string, init?: RequestInit) => Promise<Response>;
	onError?: (error: unknown) => void;
}): Promise<PriceUpdates> {
	const intervalMs = options.intervalMs ?? DAY_MS;
	const fetchList = options.fetch ?? fetch;
	const etagFile = `${options.file}.etag`;
	const { url, set } = priceHooks();

	const cached = await readFile(options.file, "utf8").catch(() => null);
	if (cached !== null) {
		try {
			const list: unknown = JSON.parse(cached);
			if (isPriceList(list)) set(list);
		} catch (error) {
			options.onError?.(error);
		}
	}

	const refresh = async () => {
		try {
			const etag = await readFile(etagFile, "utf8").catch(() => null);
			const response = await fetchList(url, {
				headers: etag ? { "if-none-match": etag } : {},
			});
			if (response.status === 304) {
				const now = asDate();
				await utimes(options.file, now, now).catch(() => undefined);
				return;
			}
			if (!response.ok) {
				throw new Error(`The price list answered ${response.status}.`);
			}
			const text = await response.text();
			const list: unknown = JSON.parse(text);
			if (!isPriceList(list)) throw new Error("The price list is not valid.");
			await writeFile(`${options.file}.tmp`, text);
			await rename(`${options.file}.tmp`, options.file);
			const nextEtag = response.headers.get("etag");
			if (nextEtag) await writeFile(etagFile, nextEtag);
			set(list);
		} catch (error) {
			options.onError?.(error);
		}
	};

	const age = await stat(options.file)
		.then((file) => timeNow() - file.mtimeMs)
		.catch(() => Number.POSITIVE_INFINITY);
	if (age >= intervalMs) await refresh();
	const timer = setInterval(() => void refresh(), intervalMs);
	timer.unref?.();
	return { refresh, stop: () => clearInterval(timer) };
}
