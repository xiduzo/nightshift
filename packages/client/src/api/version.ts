import { appVersionWords, otherVersion } from "@nightshift/refusal";

export function versionMessage(
	app: "page" | "phone",
	said: number | null | undefined,
): string | null {
	if (said === null) return null;
	const host = otherVersion(said);
	return host ? appVersionWords(app, host) : null;
}
