import { createQueryClient as createSharedQueryClient } from "@nightshift/client";
import {
	focusManager,
	onlineManager,
	type QueryClient,
} from "@tanstack/react-query";
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import { AppState } from "react-native";

import { setPhoneQueryDefaults } from "./query-defaults";

function followAppState() {
	focusManager.setEventListener((setFocused) => {
		const subscription = AppState.addEventListener("change", (state) => {
			setFocused(state === "active");
		});
		return () => subscription.remove();
	});
}

function followNetwork() {
	onlineManager.setEventListener((setOnline) => {
		const ask = () =>
			getNetworkStateAsync().then(
				(state) => setOnline(state.isConnected !== false),
				() => undefined,
			);
		void ask();
		const network = addNetworkStateListener((state) => {
			setOnline(state.isConnected !== false);
		});
		const app = AppState.addEventListener("change", (state) => {
			if (state === "active") void ask();
		});
		return () => {
			network.remove();
			app.remove();
		};
	});
}

export function createQueryClient(): QueryClient {
	followAppState();
	followNetwork();
	const client = createSharedQueryClient();
	setPhoneQueryDefaults(client);
	return client;
}
