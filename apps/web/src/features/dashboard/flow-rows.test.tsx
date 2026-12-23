import { afterEach, expect, mock, setSystemTime, test } from "bun:test";
import type { ReactNode } from "react";

mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const router = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
	...router,
	Link: ({ children }: { children?: ReactNode }) => <a href="/">{children}</a>,
}));

const { parseInstant } = await import("@nightshift/client");
const { act, cleanup, render } = await import("@testing-library/react");
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { FlowRows } = await import("./flow-rows");

type Rows = NonNullable<Parameters<typeof FlowRows>[0]["rows"]>;
type Row = Rows[number];
type Project = Parameters<typeof FlowRows>[0]["project"];

const NOW = parseInstant("2026-06-10T12:00:00.000Z");
const project = { id: "p1", name: "Research" } as Project;

function row(name: string, extra: Partial<Row> = {}): Row {
	const last = {
		runId: `${name}-1`,
		status: "finished" as const,
		startedAt: NOW - 30_000,
		cleaner: null,
		ms: 60_000,
		costUsd: 0.5,
		energy: null,
	};
	return {
		name,
		last,
		lastRuns: [last],
		runs: 2,
		rate: 50,
		cost: null,
		tokenUse: null,
		energy: null,
		energyMeasured: false,
		cleaner: null,
		unfinished: { count: 0, costUsd: 0, tokens: 0, wh: null },
		unknownCost: 0,
		freeRuns: 0,
		watch: {
			level: null,
			attention: {
				planned: 0,
				unplanned: 0,
				before: { planned: 0, unplanned: 0 },
				causes: [],
				perWeek: [],
			},
			length: null,
			signals: [],
		},
		steady: { cost: null, time: null, energy: null },
		...extra,
	};
}

const clocks = new Set<() => void>();
const realSetInterval = globalThis.setInterval;

function holdTheClocks() {
	globalThis.setInterval = ((tick: () => void) => {
		clocks.add(tick);
		return 0;
	}) as unknown as typeof setInterval;
}

afterEach(() => {
	cleanup();
	clocks.clear();
	globalThis.setInterval = realSetInterval;
	setSystemTime();
});

function page(rows: Rows) {
	return (
		<TooltipProvider>
			<FlowRows project={project} rows={rows} range={7} />
		</TooltipProvider>
	);
}

test("a row shows the new run of its flow, and the other rows keep their text", () => {
	setSystemTime(NOW);
	const research = row("research");
	const outreach = row("outreach", { rate: 40 });
	const view = render(page([research, outreach]));
	expect(view.container.textContent).toContain("50% finished");

	view.rerender(page([{ ...research, runs: 3, rate: 67 }, outreach]));

	expect(view.container.textContent).toContain("67% finished");
	expect(view.container.textContent).not.toContain("50% finished");
	expect(view.container.textContent).toContain("40% finished");
});

test("a minute later, each row says how long ago its last run started", async () => {
	setSystemTime(NOW);
	holdTheClocks();
	const level = { level: "own" as const, since: NOW - 59 * 60_000 - 30_000 };
	const research = row("research");
	const view = render(
		page([{ ...research, watch: { ...research.watch, level } }]),
	);
	expect(view.container.textContent).toContain("Last run just now");
	expect(view.container.textContent).toContain("since 59 minutes ago");

	setSystemTime(NOW + 60_000);
	await act(async () => {
		for (const tick of clocks) tick();
	});

	expect(view.container.textContent).toContain("Last run 1 minute ago");
	expect(view.container.textContent).toContain("since 1 hour ago");
});
