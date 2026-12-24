import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Component, type ReactNode, Suspense } from "react";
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

function Words({ words }: { words: string }) {
	return <p>{words}</p>;
}

function part() {
	let loads = 0;
	const Part = idlePart(async () => {
		loads++;
		return Words;
	});
	return { Part, loads: () => loads };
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
	return (
		<Suspense fallback={<p>Loading</p>}>
			{open && ready ? <Part words="The form" /> : <p>Closed</p>}
		</Suspense>
	);
}

async function settle(ms = 0) {
	await act(async () => {
		jest.advanceTimersByTime(ms);
		await Promise.resolve();
	});
}

test("the page loads a part when it is idle, and the part then shows at once", async () => {
	const { Part, loads } = part();
	const view = render(<Page />);
	expect(loads()).toBe(0);
	await settle(300);
	expect(loads()).toBe(1);

	view.rerender(
		<Page>
			<Overlay Part={Part} open />
		</Page>,
	);
	expect(screen.getByText("The form")).toBeTruthy();
	expect(screen.queryByText("Loading")).toBeNull();
	expect(loads()).toBe(1);
});

test("a part made after the page is ready also loads when the page is idle", async () => {
	render(<Page />);
	await settle(300);
	const { loads } = part();
	expect(loads()).toBe(0);
	await settle(300);
	expect(loads()).toBe(1);
});

test("the page loads its parts in the idle time that the browser gives", async () => {
	const asked: (() => void)[] = [];
	globalThis.requestIdleCallback = ((start: () => void) => {
		asked.push(start);
		return 1;
	}) as typeof requestIdleCallback;
	const { loads } = part();
	render(<Page />);
	await settle(10_000);
	expect(loads()).toBe(0);
	for (const start of asked) start();
	expect(loads()).toBe(1);
});

test("an overlay that opens before its part is loaded waits, loads the part once and then opens complete", async () => {
	const { Part, loads } = part();
	const view = render(<Overlay Part={Part} open={false} />);
	expect(loads()).toBe(0);

	view.rerender(<Overlay Part={Part} open />);
	expect(screen.getByText("Closed")).toBeTruthy();
	await settle();
	expect(screen.getByText("The form")).toBeTruthy();
	expect(screen.queryByText("Loading")).toBeNull();

	render(<Page />);
	await settle(300);
	expect(loads()).toBe(1);
});

class Failure extends Component<{ children: ReactNode }, { failed: boolean }> {
	override state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	override render() {
		return this.state.failed ? <p>Could not load</p> : this.props.children;
	}
}

test("an overlay whose part does not load opens and shows the failure", async () => {
	const Part = idlePart<{ words: string }>(async () => {
		throw new Error("offline");
	});
	const realError = console.error;
	console.error = () => {};
	render(
		<Failure>
			<Overlay Part={Part} open />
		</Failure>,
	);
	await settle();
	await settle();
	console.error = realError;
	expect(screen.getByText("Could not load")).toBeTruthy();
});
