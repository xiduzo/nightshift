import { describe, expect, test } from "bun:test";
import { htmlPage } from "./html-page";

const FILL = "The lab keeps one shelf for each team and counts it on Friday. ";

const page = (body: string) =>
	`<!doctype html><html><head><title>Shelves</title></head><body>
<nav><a href="/all">Every shelf of the lab</a></nav>
<main><article><h1>Shelves</h1><p>${FILL.repeat(8)}</p>${body}
<p>${FILL.repeat(4)}</p></article></main>
<footer><a href="/terms">Terms of the lab shop</a></footer></body></html>`;

const markdownOf = async (body: string) => {
	const seen = await htmlPage(page(body), "https://lab.example/shelves");
	if (!("kind" in seen) || seen.kind !== "html") throw new Error("not read");
	return seen.markdown;
};

describe("a page's tables", () => {
	test("a table that only a wide screen shows stays, with its column names", async () => {
		const markdown = await markdownOf(`<h2>Compare the shelves</h2>
<section class="hidden min-[740px]:block"><table><tbody>
<tr><th>Shelf</th><th>Small</th><th>Large</th></tr>
<tr><th>Boxes</th><td>4 boxes</td><td>12 boxes</td></tr>
<tr><th>Lock</th><td colSpan="2">A lock with a key</td></tr>
</tbody></table></section>
<div class="hidden"><p>Sign up for the shelf letter today.</p></div>`);
		expect(markdown).toContain("| Shelf | Small | Large |");
		expect(markdown).toContain("| Boxes | 4 boxes | 12 boxes |");
		expect(markdown).toContain(
			"| Lock | A lock with a key | A lock with a key |",
		);
		expect(markdown).not.toContain("shelf letter");
		expect(markdown).not.toContain("Every shelf of the lab");
		expect(markdown).not.toContain("Terms of the lab shop");
	});

	test("a fact box beside the text stays as a table", async () => {
		const markdown = await markdownOf(`<table class="infobox">
<tr><th colspan="2">North shelf</th></tr>
<tr><th>Keeper</th><td>Team Heron</td></tr>
<tr><th>Opened</th><td>4 March 2021</td></tr>
<tr><th>Height</th><td>2.4 m</td></tr></table>`);
		expect(markdown).toContain("| Keeper | Team Heron |");
		expect(markdown).toContain("| Opened | 4 March 2021 |");
		expect(markdown).toContain("| Height | 2.4 m |");
	});

	test("a cell over several rows fills each of its rows", async () => {
		const markdown = await markdownOf(`<table>
<tr><th>Team</th><th>Shelf</th><th>Day</th></tr>
<tr><td rowspan="2">Heron</td><td>North</td><td>Monday</td></tr>
<tr><td>South</td><td>Friday</td></tr>
<tr><td>Wren</td><td>East</td><td>Tuesday</td></tr></table>`);
		expect(markdown).toContain("| Heron | North | Monday |");
		expect(markdown).toContain("| Heron | South | Friday |");
		expect(markdown).toContain("| Wren | East | Tuesday |");
	});
});

describe("a page's code", () => {
	test("keeps a word of the code that is also a label of a page", async () => {
		const token = (text: string) => `<span class="tok">${text}</span>`;
		const line = (name: string) =>
			`${token("const")} ${name} = ${token("box")}.${token(name)};`;
		const markdown = await markdownOf(
			`<div class="highlight"><pre>${[
				"keeper",
				"title",
				"author",
				"share",
				"follow",
				"height",
			]
				.map(line)
				.join("\n")}</pre></div>`,
		);
		expect(markdown).toContain("const author = box.author;");
		expect(markdown).toContain("const share = box.share;");
		expect(markdown).toContain("const follow = box.follow;");
		expect(markdown).toContain("const height = box.height;");
	});
});
