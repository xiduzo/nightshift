import {
	type Mutation,
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import type { ApiQueryUtils } from "../api";
import { learningKey, type NoteScope } from "./learnings";
import { createKnowledgeQueries } from "./queries";

type Settled = { projectId: string; id: string };

export type SettleFailure = {
	title: string;
	message: string;
	learning: Settled;
};

type SettleDecision = "keep" | "delete";

function settledKey(
	mutation: Mutation<unknown, Error, unknown>,
): string | null {
	const { status, variables } = mutation.state;
	if (status !== "pending" && status !== "success") return null;
	return variables ? learningKey(variables as Settled) : null;
}

export function useSettleLearnings(
	orpc: ApiQueryUtils,
	options: { onFailed?: (failure: SettleFailure) => void } = {},
) {
	const { onFailed } = options;
	const knowledge = useMemo(() => createKnowledgeQueries(orpc), [orpc]);
	const keepOptions = useMemo(() => knowledge.keep(), [knowledge]);
	const deleteOptions = useMemo(() => knowledge.delete(), [knowledge]);
	const queryClient = useQueryClient();

	const readAgain = () =>
		Promise.all(
			[knowledge.learningsKey(), knowledge.getKey(), knowledge.reviewKey()].map(
				(queryKey) => queryClient.invalidateQueries({ queryKey }),
			),
		);
	const keep = useMutation({
		...keepOptions,
		onError: (error, learning) =>
			onFailed?.({
				title: "The learning was not kept",
				message: error.message,
				learning,
			}),
		onSettled: readAgain,
	});
	const remove = useMutation({
		...deleteOptions,
		onError: (error, learning) =>
			onFailed?.({
				title: "The learning was not deleted",
				message: error.message,
				learning,
			}),
		onSettled: readAgain,
	});

	const kept = useMutationState({
		filters: { mutationKey: keepOptions.mutationKey },
		select: settledKey,
	});
	const deleted = useMutationState({
		filters: { mutationKey: deleteOptions.mutationKey },
		select: settledKey,
	});
	const settledList = [...kept, ...deleted].filter(
		(key): key is string => key !== null,
	);
	const settledId = settledList.join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the joined keys say when the set changes.
	const settled: ReadonlySet<string> = useMemo(
		() => new Set(settledList),
		[settledId],
	);

	const keepMutate = keep.mutate;
	const removeMutate = remove.mutate;
	const settle = useCallback(
		(learning: Settled, decision: SettleDecision, scope?: NoteScope) => {
			const input = { projectId: learning.projectId, id: learning.id };
			if (decision === "keep") keepMutate(scope ? { ...input, scope } : input);
			else removeMutate(input);
		},
		[keepMutate, removeMutate],
	);

	return { settled, settle };
}
