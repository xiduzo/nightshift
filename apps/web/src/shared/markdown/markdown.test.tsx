import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { Markdown } from "./markdown";

beforeEach(() => {
	jest.useFakeTimers();
});

afterEach(() => {
	cleanup();
	jest.useRealTimers();
});

const item = (n: number) => `- item ${n} of the long list\n`;
const list = (items: number) =>
	Array.from({ length: items }, (_, n) => item(n)).join("");

function shownItems(container: HTMLElement): number {
	return container.getElementsByTagName("li").length;
}

async function grow(view: ReturnType<typeof render>, text: string) {
	await act(async () => view.rerender(<Markdown text={text} />));
}

async function wait(ms: number) {
	await act(async () => {
		jest.advanceTimersByTime(ms);
	});
}

test("a long block that grows shows its new lines at most once each 250 ms, and all of them at the end", async () => {
	const view = render(<Markdown text="- first\n" />);
	await grow(view, list(400));
	expect(shownItems(view.container)).toBe(400);

	await grow(view, list(401));
	await grow(view, list(402));
	expect(shownItems(view.container)).toBe(400);

	await wait(249);
	expect(shownItems(view.container)).toBe(400);
	await wait(1);
	expect(shownItems(view.container)).toBe(402);

	await grow(view, list(403));
	expect(shownItems(view.container)).toBe(402);
	await wait(250);
	expect(shownItems(view.container)).toBe(403);
	expect(view.container.textContent).toContain("item 402 of the long list");

	await wait(250);
	await grow(view, list(404));
	expect(shownItems(view.container)).toBe(404);
});

test("a short block shows each new line at once", async () => {
	const view = render(<Markdown text="- first\n" />);
	await grow(view, list(10));
	await grow(view, list(11));
	await grow(view, list(12));
	expect(shownItems(view.container)).toBe(12);
});

test("a long block that is replaced by another text shows the other text at once", async () => {
	const view = render(<Markdown text="- first\n" />);
	await grow(view, list(400));
	await grow(view, `Another answer.\n\n${list(400)}`);
	expect(view.container.textContent).toContain("Another answer.");
});

test("a long block that ends while a paragraph starts after it keeps each part once", async () => {
	const view = render(<Markdown text="- first\n" />);
	await grow(view, list(400));
	await grow(view, `${list(400)}\nThe list is complete.`);
	await wait(250);
	expect(shownItems(view.container)).toBe(400);
	expect(
		view.container.textContent?.split("The list is complete.").length,
	).toBe(2);
});
