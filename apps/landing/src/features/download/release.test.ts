import { expect, test } from "bun:test";

import { DOWNLOADS, systemOf } from "./release";

test("a Mac gets the Mac download", () => {
	expect(
		systemOf(
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
		),
	).toBe("mac");
});

test("a Linux computer gets the Linux download", () => {
	expect(
		systemOf("Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101"),
	).toBe("linux");
});

test("a phone and a Windows computer get no download of their own", () => {
	expect(
		systemOf("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36"),
	).toBeUndefined();
	expect(
		systemOf("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)"),
	).toBeUndefined();
	expect(
		systemOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"),
	).toBeUndefined();
});

test("each download is a file of the latest release", () => {
	for (const { href } of DOWNLOADS) {
		expect(href).toStartWith(
			"https://github.com/xiduzo/nightshift/releases/latest/download/",
		);
	}
});
