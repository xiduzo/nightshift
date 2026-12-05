import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { QueryClient } from "@tanstack/react-query";
import {
	persistQueryClientRestore,
	persistQueryClientSave,
} from "@tanstack/react-query-persist-client";
import Constants from "expo-constants";
import { Directory, File, Paths } from "expo-file-system";
import * as Updates from "expo-updates";

import {
	changesCache,
	firstPageOnly,
	KEPT_MAX_AGE_MS,
	keptChange,
	keptQuery,
} from "./kept-queries";

const BUSTER = `${Constants.expoConfig?.version ?? "0"}:${Updates.updateId ?? "embedded"}`;

function folder(): Directory {
	return new Directory(Paths.cache, "kept-queries");
}

function fileOf(key: string): File {
	return new File(folder(), `${encodeURIComponent(key)}.json`);
}

const forgotten = new Set<string>();

const storage = {
	async getItem(key: string): Promise<string | null> {
		const file = fileOf(key);
		return file.exists ? file.text() : null;
	},
	async setItem(key: string, value: string): Promise<void> {
		if (forgotten.has(key)) return;
		const dir = folder();
		if (!dir.exists) dir.create({ intermediates: true });
		const file = fileOf(key);
		if (!file.exists) file.create();
		await file.write(value);
	},
	async removeItem(key: string): Promise<void> {
		const file = fileOf(key);
		if (file.exists) file.delete();
	},
};

function keyOf(address: string, personId: string): string {
	return `${address} ${personId}`;
}

export function keepQueries(
	queryClient: QueryClient,
	address: string,
	personId: string,
): [stop: () => void, restored: Promise<void>] {
	const key = keyOf(address, personId);
	forgotten.delete(key);
	const options = {
		queryClient,
		persister: createAsyncStoragePersister({
			storage,
			key,
			serialize: (kept) => JSON.stringify(firstPageOnly(kept)),
		}),
		maxAge: KEPT_MAX_AGE_MS,
		buster: BUSTER,
		dehydrateOptions: { shouldDehydrateQuery: keptQuery },
	};
	const save = () => {
		persistQueryClientSave(options).catch(() => undefined);
	};
	let unsubscribe: (() => void) | undefined;
	let stopped = false;
	const stop = () => {
		stopped = true;
		unsubscribe?.();
	};
	const restored = persistQueryClientRestore(options).then(() => {
		if (!stopped) {
			const queries = queryClient.getQueryCache().subscribe((event) => {
				if (keptChange(event)) save();
			});
			const mutations = queryClient.getMutationCache().subscribe((event) => {
				if (changesCache(event.type)) save();
			});
			unsubscribe = () => {
				queries();
				mutations();
			};
		}
		return queryClient.invalidateQueries({
			predicate: keptQuery,
			refetchType: "none",
		});
	});
	return [stop, restored];
}

export function forgetKeptQueries(
	address: string,
	personId: string,
): Promise<void> {
	const key = keyOf(address, personId);
	forgotten.add(key);
	return storage.removeItem(key).catch(() => undefined);
}
