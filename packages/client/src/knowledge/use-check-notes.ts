import { messageOf } from "@nightshift/refusal";
import {
	type Mutation,
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import type { ApiQueryUtils } from "../api";
import {
	type NoteAsk,
	type NoteScope,
	noteAsk,
	type WaitingLearning,
} from "./learnings";
import { createKnowledgeQueries } from "./queries";

export type NoteToCheck = {
	projectId: string;
	learningId: string;
	index: number;
	note: string;
	scope: NoteScope;
	ask: NoteAsk;
	nearTo: NonNullable<WaitingLearning["nearTo"]>[number];
	waits: NonNullable<WaitingLearning["waits"]>[number];
	mayDecide: boolean;
	proposedAt: number;
};

export type NoteFailure = {
	title: string;
	message: string;
	note: NoteToCheck | null;
};

function keyOf(note: {
	projectId: string;
	learningId: string;
	note: string;
}): string {
	return JSON.stringify([note.projectId, note.learningId, note.note]);
}

export function checkedNoteKey(input: {
	projectId: string;
	learningId?: string;
	note: string;
	replaces?: { learningId: string; note?: string };
}): string | null {
	if (input.learningId !== undefined) {
		return keyOf({ ...input, learningId: input.learningId });
	}
	const { replaces } = input;
	if (replaces?.note === undefined) return null;
	return keyOf({
		projectId: input.projectId,
		learningId: replaces.learningId,
		note: replaces.note,
	});
}

function checkedKey(
	mutation: Mutation<unknown, Error, unknown>,
): string | null {
	const { status, variables } = mutation.state;
	if ((status !== "pending" && status !== "success") || !variables) {
		return null;
	}
	return checkedNoteKey(variables as Parameters<typeof checkedNoteKey>[0]);
}

export function notesToCheck(
	learnings: readonly WaitingLearning[],
	checked: ReadonlySet<string>,
): NoteToCheck[] {
	return learnings.flatMap((learning) =>
		learning.notes.flatMap((note, index) => {
			const one: NoteToCheck = {
				projectId: learning.projectId,
				learningId: learning.id,
				index,
				note,
				scope: learning.scopes[index] ?? { kind: "project" },
				ask: noteAsk(learning.changes[index] ?? null),
				nearTo: learning.nearTo?.[index] ?? [],
				waits: learning.waits?.[index] ?? null,
				mayDecide: learning.mayDecide,
				proposedAt: learning.proposedAt,
			};
			return checked.has(keyOf(one)) ? [] : [one];
		}),
	);
}

export function useCheckNotes(
	orpc: ApiQueryUtils,
	options: { onFailed?: (failure: NoteFailure) => void } = {},
) {
	const { onFailed } = options;
	const knowledge = useMemo(() => createKnowledgeQueries(orpc), [orpc]);
	const settleOptions = useMemo(() => knowledge.settleNote(), [knowledge]);
	const tellOptions = useMemo(() => knowledge.tell(), [knowledge]);
	const queryClient = useQueryClient();

	const readAgain = () =>
		Promise.all(
			[knowledge.learningsKey(), knowledge.getKey(), knowledge.reviewKey()].map(
				(queryKey) => queryClient.invalidateQueries({ queryKey }),
			),
		);
	const settleNote = useMutation({ ...settleOptions, onSettled: readAgain });
	const tellNote = useMutation({ ...tellOptions, onSettled: readAgain });

	const settledKeys = useMutationState({
		filters: { mutationKey: settleOptions.mutationKey },
		select: checkedKey,
	});
	const replacedKeys = useMutationState({
		filters: { mutationKey: tellOptions.mutationKey },
		select: checkedKey,
	});
	const checkedList = [...settledKeys, ...replacedKeys].filter(
		(key): key is string => key !== null,
	);
	const checkedId = checkedList.join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: the joined keys say when the set changes.
	const checked: ReadonlySet<string> = useMemo(
		() => new Set(checkedList),
		[checkedId],
	);

	const waiting = useCallback(
		(learnings: readonly WaitingLearning[]) => notesToCheck(learnings, checked),
		[checked],
	);

	const settleMutate = settleNote.mutate;
	const settle = useCallback(
		(note: NoteToCheck, decision: "keep" | "delete", scope?: NoteScope) => {
			const { projectId, learningId, index } = note;
			settleMutate(
				{
					projectId,
					learningId,
					index,
					note: note.note,
					decision,
					...(decision === "keep" && scope ? { scope } : {}),
				},
				{
					onError: (error) =>
						onFailed?.({
							title:
								decision === "keep"
									? "The note was not kept"
									: "The note was not deleted",
							message: error.message,
							note,
						}),
				},
			);
		},
		[settleMutate, onFailed],
	);

	const tellMutate = tellNote.mutateAsync;
	const tell = useCallback(
		async (input: {
			projectId: string;
			note: string;
			replaces?: NoteToCheck;
			scope?: NoteScope;
		}): Promise<boolean> => {
			const { projectId, note, replaces, scope } = input;
			try {
				await tellMutate({
					projectId,
					note,
					...(scope ? { scope } : {}),
					...(replaces
						? {
								replaces: {
									learningId: replaces.learningId,
									index: replaces.index,
									note: replaces.note,
								},
							}
						: {}),
				});
				return true;
			} catch (error) {
				onFailed?.({
					title: "The note was not kept",
					message: messageOf(error),
					note: replaces ?? null,
				});
				return false;
			}
		},
		[tellMutate, onFailed],
	);

	return { waiting, settle, tell, telling: tellNote.isPending };
}
