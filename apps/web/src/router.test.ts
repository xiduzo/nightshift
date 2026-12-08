import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Glob } from "bun";

const routesFolder = new URL("./routes/", import.meta.url).pathname;

function routeFiles(): { id: string; text: string }[] {
	return [...new Glob("**/*.tsx").scanSync(routesFolder)].flatMap((file) => {
		const text = readFileSync(routesFolder + file, "utf8");
		const id = /createFileRoute\("([^"]+)"\)/.exec(text)?.[1];
		return id ? [{ id, text }] : [];
	});
}

function routeIds(): string[] {
	return routeFiles().map((route) => route.id);
}

test("no page waits for a flow that is gone", () => {
	const ids = routeIds();
	expect(ids).toContain("/inbox");
	expect(ids.filter((id) => id.startsWith("/_auth"))).toEqual([]);
});

test("a page with reads starts them as it first opens, not after the account answers", () => {
	const reading = routeFiles().filter((route) =>
		route.text.includes("loader:"),
	);
	expect(reading.map((route) => route.id)).toContain("/");
	expect(
		reading
			.filter((route) => !route.text.includes("ssr: false"))
			.map((route) => route.id),
	).toEqual([]);
});
