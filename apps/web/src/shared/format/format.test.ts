import { expect, test } from "bun:test";

import { formatTokens } from "./format";

test("a token count from the kept formatter is the text of a new formatter", () => {
	const counts = [
		0,
		999,
		1000,
		999_949,
		999_950,
		1_500_000_000,
		...Array.from({ length: 3000 }, (_, n) => n * 977),
	];
	const wrong = counts.filter(
		(count) =>
			formatTokens(count) !==
			new Intl.NumberFormat("en-US", { notation: "compact" }).format(count),
	);
	expect(wrong).toEqual([]);
});
