import * as SecureStore from "expo-secure-store";

function keyOf(address: string): string {
	return `nightshift.space.${address.replace(/[^A-Za-z0-9]/g, "_")}`;
}

export function loadSpaceChoice(address: string): Promise<string | null> {
	return SecureStore.getItemAsync(keyOf(address)).catch(() => null);
}

export function saveSpaceChoice(
	address: string,
	spaceId: string,
): Promise<void> {
	return SecureStore.setItemAsync(keyOf(address), spaceId);
}

export function forgetSpaceChoice(address: string): Promise<void> {
	return SecureStore.deleteItemAsync(keyOf(address));
}
