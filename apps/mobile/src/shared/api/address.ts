function inDevelopment(): boolean {
	return typeof __DEV__ !== "undefined" && __DEV__;
}

export function hostAddressOf(
	input: string,
	options: { allowHttp?: boolean } = {},
): string | null {
	const allowHttp = options.allowHttp ?? inDevelopment();
	const text = input.trim();
	if (!text) return null;
	const withScheme = /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`;
	try {
		const url = new URL(withScheme);
		if (url.protocol === "https:") return url.origin;
		if (url.protocol === "http:" && allowHttp) return url.origin;
		return null;
	} catch {
		return null;
	}
}

export function needsHttps(input: string): boolean {
	return /^http:\/\//i.test(input.trim()) && hostAddressOf(input) === null;
}
