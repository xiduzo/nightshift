import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Glob } from "bun";

const routesFolder = new URL("./routes/", import.meta.url).pathname;

function routeIds(): string[] {
	return [...new Glob("**/*.tsx").scanSync(routesFolder)].flatMap((file) => {
		const text = readFileSync(routesFolder + file, "utf8");
		const id = /createFileRoute\("([^"]+)"\)/.exec(text)?.[1];
		return id ? [id] : [];
	});
}

test("no page waits for a flow that is gone", () => {
	const ids = routeIds();
	expect(ids).toContain("/inbox");
	expect(ids.filter((id) => id.startsWith("/_auth"))).toEqual([]);
});
