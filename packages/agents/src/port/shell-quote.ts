const SAFE_WORD = /^[\w@%+=:,./-]+$/;

export function shellQuoteAlways(value: string): string {
	return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function shellQuote(value: string): string {
	return SAFE_WORD.test(value) ? value : shellQuoteAlways(value);
}
