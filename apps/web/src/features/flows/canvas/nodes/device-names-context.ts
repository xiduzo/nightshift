import { createContext, useContext } from "react";

export const DeviceNamesContext = createContext<ReadonlyMap<string, string>>(
	new Map(),
);

export function useDeviceLabel(device: string): string {
	const names = useContext(DeviceNamesContext);
	return names.get(device) ?? "another computer";
}
