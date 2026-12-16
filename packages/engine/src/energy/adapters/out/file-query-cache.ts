import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { now } from "@nightshift/time";
import {
	type DehydratedState,
	dehydrate,
	hydrate,
	QueryClient,
	type QueryKey,
} from "@tanstack/query-core";

export type FileQueryCache = {
	read<T>(queryKey: QueryKey, fetch: () => Promise<T>): Promise<T | null>;
};

export function fileQueryCache(options: {
	cacheFile: string | null;
	staleTime: number;
	gcTime: number;
}): FileQueryCache {
	const client = new QueryClient({
		defaultOptions: {
			queries: {
				retry: false,
				staleTime: options.staleTime,
				gcTime: options.gcTime,
			},
		},
	});
	let loaded: Promise<void> | null = null;

	const load = (): Promise<void> => {
		loaded ??= (async () => {
			if (!options.cacheFile) return;
			try {
				const text = await readFile(options.cacheFile, "utf8");
				hydrate(client, JSON.parse(text) as DehydratedState);
			} catch {}
		})();
		return loaded;
	};

	let saving: Promise<void> = Promise.resolve();
	const write = async (file: string): Promise<void> => {
		const next = `${file}.next`;
		await mkdir(dirname(file), { recursive: true });
		await writeFile(next, JSON.stringify(dehydrate(client)));
		await rename(next, file);
	};
	const save = (): Promise<void> => {
		const file = options.cacheFile;
		if (!file) return saving;
		saving = saving.then(() => write(file)).catch(() => {});
		return saving;
	};

	const fetchAndSave = async <T>(
		queryKey: QueryKey,
		fetch: () => Promise<T>,
	): Promise<T> => {
		const data = await client.fetchQuery({ queryKey, queryFn: fetch });
		await save();
		return data;
	};

	return {
		async read<T>(queryKey: QueryKey, fetch: () => Promise<T>) {
			await load();
			const cached = client.getQueryData<T>(queryKey);
			if (cached !== undefined) {
				const updated = client.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
				if (now() - updated >= options.staleTime) {
					void fetchAndSave(queryKey, fetch).catch(() => {});
				}
				return cached;
			}
			try {
				return await fetchAndSave(queryKey, fetch);
			} catch {
				return null;
			}
		},
	};
}
