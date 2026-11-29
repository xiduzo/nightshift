import type { KeptNote, NoteScope, RetiredNote } from "@nightshift/client";
import { retiredLearningPath } from "@nightshift/flows";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { toastFailure } from "@/shared/failure";
import { knowledgeMutations, knowledgeQueries } from "../queries";

/**
 * The notes people kept in a project, and what a person does with one:
 * retire it, move it, or restore a retired one. Each goes out at once. A
 * retire has Undo in its toast: that restores the note.
 */
export function useKeptNotes(projectId: string) {
	const queryClient = useQueryClient();
	const kept = useQuery(knowledgeQueries.kept(projectId));
	const readAgain = () =>
		Promise.all(
			[knowledgeQueries.keptKey(), knowledgeQueries.retiredKey()].map(
				(queryKey) => queryClient.invalidateQueries({ queryKey }),
			),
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
				const file = retiredLearningPath(note.file);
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
	const move = useMutation(
		knowledgeMutations.moveNote({
			onSuccess: () =>
				toast.success("Moved. Agents get the note there from now on."),
			onError: toastFailure("The note was not moved"),
			onSettled: readAgain,
		}),
	);
	const named = ({ file, id }: { file: string; id: string }) => ({
		projectId,
		file,
		id,
	});
	return {
		notes: kept.data,
		loading: kept.isLoading,
		error: kept.error,
		retire: (note: KeptNote) => retire.mutate(named(note)),
		/** The note a retire is on its way for, by its file and id. */
		retiring: retire.isPending ? retire.variables : null,
		/** Resolves once the note moved. Rejects when it did not: the toast says why. */
		move: (note: KeptNote, scope: NoteScope) =>
			move.mutateAsync({ ...named(note), scope }),
		moving: move.isPending,
		restore: (note: RetiredNote) => restore.mutate(named(note)),
		restoring: restore.isPending ? restore.variables : null,
	};
}

export type KeptNotes = ReturnType<typeof useKeptNotes>;
