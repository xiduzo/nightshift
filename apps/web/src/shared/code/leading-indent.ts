const TAB_SIZE = 8;

export function leadingIndent(text: string): number {
	let columns = 0;
	for (const char of text) {
		if (char === " ") columns += 1;
		else if (char === "\t") columns += TAB_SIZE - (columns % TAB_SIZE);
		else return columns;
	}
	return 0;
}
