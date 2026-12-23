import type { NoteScope } from "@nightshift/client";
import { learningPathIn } from "@nightshift/flows";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { toastFailure } from "@/shared/failure";
import { knowledgeMutations, knowledgeQueries } from "../queries";

type FiledNote = { file: string; id: string };

const same = (a: FiledNote | null | undefined, b: FiledNote) =>
	a?.file === b.file && a.id === b.id;

export function useNoteActions(projectId: string) {
	const queryClient = useQueryClient();
	const readAgain = () =>
		Promise.all(
			[
				knowledgeQueries.keptKey(),
				knowledgeQueries.retiredKey(),
				knowledgeQueries.trialKey(),
				knowledgeQueries.learnedKey(),
			].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
		);
	const restore = useMutation(
		knowledgeMutations.restoreNote({
			onSuccess: () => toast.success("Restored. Agents get the note again."),
			onError: toastFailure("The note was not restored"),
			onSettled: readAgain,
		}),
	);
	const retire = useMutation(
		knowledgeMutations.retireNote({
			onSuccess: (_, note) => {
				const file =
					learningPathIn(note.file, "accepted", "retired") ??
					learningPathIn(note.file, "trial", "retired");
				toast.success(
					"Retired. Agents no longer get the note.",
					file
						? {
								action: {
									label: "Undo",
									onClick: () => restore.mutate({ ...note, file }),
								},
							}
						: {},
				);
			},
			onError: toastFailure("The note was not retired"),
			onSettled: readAgain,
		}),
	);
	const keep = useMutation(
		knowledgeMutations.keepNote({
			onSuccess: () =>
				toast.success("Kept. Agents get the note from their next step."),
			onError: toastFailure("The note was not kept"),
			onSettled: readAgain,
		}),
	);
	const move = useMutation(
		knowledgeMutations.moveNote({
			onSuccess: () =>
				toast.success("Moved. Agents get the note there from now on."),
			onError: toastFailure("The note was not moved"),
			onSettled: readAgain,
		}),
	);
	const named = ({ file, id }: FiledNote) => ({ projectId, file, id });
	const retireNote = retire.mutate;
	const retireNamed = useCallback(
		({ file, id }: FiledNote) => retireNote({ projectId, file, id }),
		[retireNote, projectId],
	);
	return {
		retire: retireNamed,
		retiring: (note: FiledNote) =>
			retire.isPending && same(retire.variables, note),
		keep: (note: FiledNote) => keep.mutate(named(note)),
		keeping: (note: FiledNote) => keep.isPending && same(keep.variables, note),
		move: (note: FiledNote, scope: NoteScope) =>
			move.mutateAsync({ ...named(note), scope }),
		moving: move.isPending,
		restore: (note: FiledNote) => restore.mutate(named(note)),
		restoring: (note: FiledNote) =>
			restore.isPending && same(restore.variables, note),
	};
}

export type NoteActions = ReturnType<typeof useNoteActions>;
