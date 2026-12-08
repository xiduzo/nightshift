import { KEPT_READS } from "@nightshift/client";
import type { QueryClient } from "@tanstack/react-query";

import { KEPT_MAX_AGE_MS } from "./kept-queries";

const MINUTE_MS = 60 * 1000;

const PHONE_STALE_MS: Readonly<Record<string, number>> = {
	"gates.list": Number.POSITIVE_INFINITY,
	"runs.list": Number.POSITIVE_INFINITY,
	"runs.get": Number.POSITIVE_INFINITY,
	"runs.step": Number.POSITIVE_INFINITY,
	"runs.artifacts": Number.POSITIVE_INFINITY,
	dashboard: 5 * MINUTE_MS,
	"projects.list": 10 * MINUTE_MS,
	"flows.list": 10 * MINUTE_MS,
	"spaces.list": 10 * MINUTE_MS,
	"schedules.list": 10 * MINUTE_MS,
};

function keyOf(path: string): [string[]] {
	return [path.split(".")];
}

export function setPhoneQueryDefaults(queryClient: QueryClient): void {
	queryClient.setDefaultOptions({
		...queryClient.getDefaultOptions(),
		mutations: {
			...queryClient.getDefaultOptions().mutations,
			networkMode: "always",
		},
	});
	const paths = new Set([...Object.keys(PHONE_STALE_MS), ...KEPT_READS]);
	for (const path of paths) {
		const staleTime = PHONE_STALE_MS[path];
		const kept = (KEPT_READS as readonly string[]).includes(path);
		queryClient.setQueryDefaults(keyOf(path), {
			...(staleTime !== undefined ? { staleTime } : {}),
			...(kept ? { gcTime: KEPT_MAX_AGE_MS } : {}),
		});
	}
}
