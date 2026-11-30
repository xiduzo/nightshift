import { createRunQueries } from "@nightshift/client";
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { Share } from "react-native";

import { useHostQueries } from "@/features/access";

export function useShareTakeOver(
	runId: string,
	command: string | null,
): () => void {
	const runQueries = useHostQueries(createRunQueries);
	const { mutate } = useMutation(runQueries.takeOver());
	return useCallback(() => {
		if (!command) return;
		void Share.share({ message: command }).then((result) => {
			if (result.action === Share.sharedAction) mutate({ runId });
		});
	}, [command, mutate, runId]);
}
