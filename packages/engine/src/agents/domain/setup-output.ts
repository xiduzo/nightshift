const ESCAPES = new RegExp(
	[
		"\\u001b\\][^\\u0007\\u001b]*(?:\\u0007|\\u001b\\\\)",
		"\\u001b\\[[0-?]*[ -/]*[@-~]",
		"\\u001b[@-Z\\\\-_]",
		"\\u009b[0-?]*[ -/]*[@-~]",
	].join("|"),
	"g",
);

const ADDRESSES = /https:\/\/[^\s"'<>`]+/g;
const CODE_QUESTION =
	/paste (?:the |your )?code|code here|enter (?:the |your )?(?:authori[sz]ation |verification |one-time |login )?code/i;
const SIGNED_IN =
	/login successful|successfully (?:logged|signed) in|you are (?:now )?(?:logged|signed) in/i;

export function plainText(text: string): string {
	return (
		text
			.replace(ESCAPES, "")
			.replace(/\r\n/g, "\n")
			.replace(/[^\n]*\r(?!\n)/g, "")
			// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what goes
			.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
	);
}

export function tailOf(text: string, max: number): string {
	if (text.length <= max) return text.trim();
	const cut = text.slice(-max);
	const line = cut.indexOf("\n");
	return (line >= 0 ? cut.slice(line + 1) : cut).trim();
}

function allowedHost(hostname: string, hosts: readonly string[]): boolean {
	return hosts.some(
		(host) => hostname === host || hostname.endsWith(`.${host}`),
	);
}

export function signInAddress(
	text: string,
	hosts: readonly string[],
	ended = false,
): string | null {
	for (const match of text.matchAll(ADDRESSES)) {
		if (!ended && match.index + match[0].length >= text.length) continue;
		const candidate = match[0].replace(/[.,;:!?)\]}>'"]+$/, "");
		let url: URL;
		try {
			url = new URL(candidate);
		} catch {
			continue;
		}
		if (url.protocol !== "https:" || url.username || url.password) continue;
		if (url.port !== "" || !allowedHost(url.hostname, hosts)) continue;
		return url.href;
	}
	return null;
}

export function asksForCode(text: string): boolean {
	return CODE_QUESTION.test(text);
}

export function saysSignedIn(text: string): boolean {
	return SIGNED_IN.test(text);
}
