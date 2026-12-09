import { describe, expect, test } from "bun:test";
import { noteWords, sameWords } from "./same-words";

const same = (a: string, b: string) => sameWords(noteWords(a), noteWords(b));

describe("sameWords", () => {
	test.each([
		[
			"Run `pnpm install --frozen-lockfile` before `pnpm test` in a new checkout.",
			"In a fresh checkout, run `pnpm install --frozen-lockfile` first and then `pnpm test`.",
		],
		[
			"Never edit files under `src/generated/`: change the OpenAPI file and run `make gen`.",
			"Do not edit `src/generated/` by hand. Change the OpenAPI file, then run `make gen`.",
		],
		[
			"Herstart de importservice nooit tijdens de nachtelijke back-up.",
			"Tijdens de nachtelijke back-up herstart je de importservice nooit.",
		],
		["Use bun.", "use  Bun"],
	])("a paraphrase is the same note: %s", (a, b) => {
		expect(same(a, b)).toBe(true);
		expect(same(b, a)).toBe(true);
	});

	test.each([
		[
			"The e2e check is a required check in the main ruleset.",
			"The e2e check is not a required check in the main ruleset.",
		],
		[
			"Book a foreign invoice with the rate of the payment date, not the invoice date.",
			"Book a foreign invoice with the rate of the invoice date, not the payment date.",
		],
		[
			"Boek een factuur zonder inkoopnummer.",
			"Boek een factuur zonder inkoopnummer niet.",
		],
		["The frontend tests run with Jest.", "The backend tests run with Jest."],
		["Use port 8080 for the local API.", "Use port 9090 for the local API."],
		[
			"The backup job writes to the bucket `backups-eu` once a night.",
			"The backup job writes to the bucket `backups-us` once a night.",
		],
		[
			"The helm-lint job runs `helm unittest --strict`.",
			"helm-unittest is pinned in the helm-chart-testing workflow and in the chart README.",
		],
		["Use bun.", "Use npm."],
	])("a note that says another thing is another note: %s", (a, b) => {
		expect(same(a, b)).toBe(false);
		expect(same(b, a)).toBe(false);
	});
});
