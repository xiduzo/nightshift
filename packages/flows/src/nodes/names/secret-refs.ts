const SECRET_REF = /\$\{([A-Za-z_][A-Za-z0-9_]{0,127})\}/g;

export type SecretPart = { text: string } | { secret: string };

export function secretParts(text: string): SecretPart[] {
	const parts: SecretPart[] = [];
	let last = 0;
	for (const match of text.matchAll(SECRET_REF)) {
		if (match.index > last) parts.push({ text: text.slice(last, match.index) });
		parts.push({ secret: match[1] ?? "" });
		last = match.index + match[0].length;
	}
	if (last < text.length || parts.length === 0) {
		parts.push({ text: text.slice(last) });
	}
	return parts;
}

export function secretNamesIn(text: string): string[] {
	return secretParts(text).flatMap((part) =>
		"secret" in part ? [part.secret] : [],
	);
}
