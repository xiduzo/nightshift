export const SELF_PAIR = "A computer cannot pair with itself." as const;

export const NOT_YOURS_HERE = "This device is not one of yours here." as const;

export const REMOVE_ACCESS_FIRST =
	"Remove the access of this device first." as const;

export const NO_ACCESS =
	"This device has no access here. Pair it again." as const;

export const NO_PERMISSION = "This device may not do this here." as const;

export const DEFAULT_DEVICE_NAME = "Device" as const;

export function twinOnlineWords(hostName: string, twinName: string): string {
	return `Night Shift on this computer is connected to ${hostName} as ${twinName}. Quit it, then pair again.`;
}
