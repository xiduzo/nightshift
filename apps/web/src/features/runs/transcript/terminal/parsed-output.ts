import {
	parseStackTrace,
	parseTestRun,
	type StackTrace,
	type TestRun,
} from "@nightshift/client";
import { useDeferredValue, useMemo } from "react";

const EAGER_CHARS = 100_000;

export function useTestRun(
	output: string | undefined,
	open: boolean,
): TestRun | null {
	const deferred = useDeferredValue(output);
	const read =
		deferred !== undefined && (open || deferred.length <= EAGER_CHARS);
	return useMemo(
		() => (read && deferred ? parseTestRun(deferred) : null),
		[read, deferred],
	);
}

export function useStackTrace(output: string | undefined): StackTrace | null {
	const deferred = useDeferredValue(output);
	return useMemo(
		() => (deferred ? parseStackTrace(deferred) : null),
		[deferred],
	);
}
