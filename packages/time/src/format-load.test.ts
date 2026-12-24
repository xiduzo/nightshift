import { afterEach, expect, test } from "bun:test";

const RelativeTimeFormat = Intl.RelativeTimeFormat;

afterEach(() => {
	Reflect.set(Intl, "RelativeTimeFormat", RelativeTimeFormat);
});

test("the module loads and formats a time on a runtime without relative time formats", async () => {
	Reflect.deleteProperty(Intl, "RelativeTimeFormat");
	const fresh: typeof import("./format") = await import(
		`./format.ts?without-relative=${Date.now()}`
	);
	expect(fresh.formatTime(Date.UTC(2026, 0, 5, 9, 30), "UTC")).toMatch(/30/);
});
