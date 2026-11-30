import { spaceChanged } from "@nightshift/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";

import { useSignedIn } from "@/features/access";
import { saveSpaceChoice } from "./space-choice";

export function useSwitchSpace() {
	const { host } = useSignedIn();
	const queryClient = useQueryClient();
	return useMutation(
		host.orpc.spaces.switch.mutationOptions({
			onSuccess: async (_done, { spaceId }) => {
				await saveSpaceChoice(host.address, spaceId).catch(() => undefined);
				await spaceChanged(queryClient);
			},
			onError: (error) => {
				Alert.alert("Could not switch the Space", error.message);
			},
		}),
	);
}
