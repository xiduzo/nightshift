export const PROTOCOL_VERSION = 6;

export type OtherVersion = "older" | "newer";

export function otherVersion(said: unknown): OtherVersion | null {
	if (said === PROTOCOL_VERSION) return null;
	return typeof said === "number" && said > PROTOCOL_VERSION
		? "newer"
		: "older";
}

const OLDER_HERE =
	"This computer runs an older version of Night Shift. Update Night Shift here.";

export function hostVersionWords(host: OtherVersion): string {
	return host === "older"
		? "This Host runs an older version of Night Shift. Update Night Shift there."
		: OLDER_HERE;
}

export function deviceVersionWords(device: OtherVersion): string {
	return device === "older"
		? "It runs an older version of Night Shift. Update Night Shift there."
		: OLDER_HERE;
}

export function appVersionWords(
	app: "page" | "phone",
	host: OtherVersion,
): string {
	if (app === "page") return "Night Shift was updated. Reload this page.";
	return host === "older"
		? hostVersionWords("older")
		: "This app is older than Night Shift on your Host. Close the app and open it again to update it.";
}
