import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { type ComponentType, type ReactNode, useEffect } from "react";
import { idlePart, useIdleParts } from "./idle-part";

const realIdle = globalThis.requestIdleCallback;

beforeEach(() => {
	jest.useFakeTimers();
	Reflect.deleteProperty(globalThis, "requestIdleCallback");
});

afterEach(() => {
	cleanup();
	jest.useRealTimers();
	globalThis.requestIdleCallback = realIdle;
});

let mounts = 0;

function Words({ words }: { words: string }) {
	useEffect(() => {
		mounts++;
	}, []);
	return <p>{words}</p>;
}

type Words = ComponentType<{ words: string }>;

function part() {
	const asked: {
		give: (part: Words) => void;
		fail: () => void;
	}[] = [];
	const Part = idlePart<{ words: string }>(
		() =>
			new Promise((give, fail) => {
				asked.push({ give, fail: () => fail(new Error("offline")) });
			}),
		{ what: "The form", whileLoading: <p>Loading</p> },
	);
	return { Part, asked };
}

function Page({ children }: { children?: ReactNode }) {
	useIdleParts();
	return children;
}

function Overlay({
	Part,
	open,
}: {
	Part: ReturnType<typeof part>["Part"];
	open: boolean;
}) {
	const ready = Part.useReady(open);
	return open && ready ? <Part words="The form is here" /> : <p>Closed</p>;
}

async function settle(ms = 0) {
	await act(async () => {
		jest.advanceTimersByTime(ms);
		await Promise.resolve();
	});
}

test("the page loads a part when it is idle, and the part then shows at once", async () => {
	const { Part, asked } = part();
	const view = render(<Page />);
	expect(asked).toHaveLength(0);
	await settle(300);
	expect(asked).toHaveLength(1);
	asked[0]?.give(Words);
	await settle();

	view.rerender(
		<Page>
			<Overlay Part={Part} open />
		</Page>,
	);
	expect(screen.getByText("The form is here")).toBeTruthy();
	expect(asked).toHaveLength(1);
});

test("a part made after the page is ready also loads when the page is idle", async () => {
	render(<Page />);
	await settle(300);
	const { asked } = part();
	expect(asked).toHaveLength(0);
	await settle(300);
	expect(asked).toHaveLength(1);
});

test("the page loads its parts in the idle time that the browser gives", async () => {
	const idle: (() => void)[] = [];
	globalThis.requestIdleCallback = ((start: () => void) => {
		idle.push(start);
		return 1;
	}) as typeof requestIdleCallback;
	const { asked } = part();
	render(<Page />);
	await settle(10_000);
	expect(asked).toHaveLength(0);
	for (const start of idle) start();
	expect(asked).toHaveLength(1);
});

test("an overlay whose part loads fast opens complete, with no loading sign, and mounts the part once", async () => {
	const { Part, asked } = part();
	const view = render(<Overlay Part={Part} open={false} />);
	expect(asked).toHaveLength(0);

	view.rerender(<Overlay Part={Part} open />);
	await settle(299);
	expect(screen.getByText("Closed")).toBeTruthy();
	expect(screen.queryByText("Loading")).toBeNull();
	const before = mounts;
	asked[0]?.give(Words);
	await settle();
	expect(screen.getByText("The form is here")).toBeTruthy();
	expect(screen.queryByText("Loading")).toBeNull();
	await settle(1_000);
	expect(mounts).toBe(before + 1);
	expect(asked).toHaveLength(1);
});

test("an overlay whose part loads slowly opens with a loading sign, then shows the part", async () => {
	const { Part, asked } = part();
	render(<Overlay Part={Part} open />);
	await settle(299);
	expect(screen.getByText("Closed")).toBeTruthy();
	await settle(1);
	expect(screen.getByText("Loading")).toBeTruthy();

	await settle(60_000);
	expect(screen.getByText("Loading")).toBeTruthy();
	asked[0]?.give(Words);
	await settle();
	expect(screen.getByText("The form is here")).toBeTruthy();
	expect(screen.queryByText("Loading")).toBeNull();
});

test("a part that does not load says so, and Try again loads it", async () => {
	const { Part, asked } = part();
	render(<Overlay Part={Part} open />);
	await settle();
	asked[0]?.fail();
	await settle(300);
	expect(screen.getByText("The form did not load")).toBeTruthy();

	fireEvent.click(screen.getByRole("button", { name: "Try again" }));
	expect(asked).toHaveLength(2);
	expect(screen.getByText("Loading")).toBeTruthy();
	asked[1]?.give(Words);
	await settle();
	expect(screen.getByText("The form is here")).toBeTruthy();
});

test("a part that did not load is loaded again when its overlay opens the next time", async () => {
	const { Part, asked } = part();
	const view = render(<Overlay Part={Part} open />);
	await settle();
	asked[0]?.fail();
	await settle(300);
	expect(screen.getByText("The form did not load")).toBeTruthy();

	view.rerender(<Overlay Part={Part} open={false} />);
	view.rerender(<Overlay Part={Part} open />);
	await settle();
	expect(asked).toHaveLength(2);
	expect(screen.queryByText("The form did not load")).toBeNull();
	asked[1]?.give(Words);
	await settle();
	expect(screen.getByText("The form is here")).toBeTruthy();
});

test("a part that did not load in the idle time is loaded again when the connection is back", async () => {
	const { asked } = part();
	render(<Page />);
	await settle(300);
	asked[0]?.fail();
	await settle(10_000);
	expect(asked).toHaveLength(1);

	dispatchEvent(new Event("online"));
	await settle(300);
	expect(asked).toHaveLength(2);
});

test("a part outside an overlay shows its place while it loads, and then itself", async () => {
	const { Part, asked } = part();
	render(<Part words="The chart is here" />);
	expect(screen.getByText("Loading")).toBeTruthy();
	asked[0]?.give(Words);
	await settle();
	expect(screen.getByText("The chart is here")).toBeTruthy();
});
