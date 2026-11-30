import { useEffect, useState } from "react";
import { AppState } from "react-native";

export function useInFront(): boolean {
	const [inFront, setInFront] = useState(AppState.currentState === "active");
	useEffect(() => {
		const subscription = AppState.addEventListener("change", (state) =>
			setInFront(state === "active"),
		);
		return () => subscription.remove();
	}, []);
	return inFront;
}
