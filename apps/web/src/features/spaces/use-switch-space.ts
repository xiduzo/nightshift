import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { spaceMutations } from "./queries";
import { useSpaceChanged } from "./space-tabs";

export function useSwitchSpace() {
	const spaceChanged = useSpaceChanged();
	return useMutation(
		spaceMutations.switch({
			onSuccess: () => spaceChanged(),
			onError: (error) => {
				toast.error(`Could not switch the Space. ${error.message}`);
			},
		}),
	);
}
