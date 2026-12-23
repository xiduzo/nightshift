import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type { RunSummary } from "@nightshift/client";
import type { ReactNode } from "react";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));
const router = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
	...router,
	Link: ({ children }: { children?: ReactNode }) => <a href="/">{children}</a>,
}));

const { cleanup, render } = await import("@testing-library/react");
const { TooltipProvider } = await import("@nightshift/ui/components/tooltip");
const { RunList } = await import("./run-list");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
	mock.module("@tanstack/react-router", () => router);
});

const device = { id: "d1", name: "Studio", thisDevice: true };

const run = (id: string, more: Partial<RunSummary>) =>
	({
		id,
		projectId: "p1",
		walker: device,
		device,
		trigger: { kind: "manual" },
		flowName: "nightly-report",
		title: id,
		branch: "",
		status: "running",
		reason: null,
		result: null,
		wakeAt: null,
		inputs: {},
		createdAt: 1_780_000_000_000,
		lastActivityAt: 1_780_000_000_000,
		endedAt: null,
		costUsd: 0,
		costEstimated: false,
		costMissing: 0,
		metrics: {
			wallMs: null,
			tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			costBasis: "unknown",
		},
		...more,
	}) as unknown as RunSummary;

const list = (runs: RunSummary[]) => (
	<TooltipProvider>
		<RunList runs={runs} isLoading={false} emptyDescription="" />
	</TooltipProvider>
);

const rowOf = (container: HTMLElement, title: string) =>
	[...container.querySelectorAll("tbody tr")].find((row) =>
		row.textContent?.includes(title),
	)?.textContent ?? "";

const titles = (container: HTMLElement) =>
	[...container.querySelectorAll("tbody tr a")].map((link) => link.textContent);

test("a row shows the new state of its run, and the other row keeps its text", () => {
	const research = run("Research", {});
	const outreach = run("Outreach", { reason: "Waits for the mail list" });
	const view = render(list([research, outreach]));
	expect(rowOf(view.container, "Research")).not.toContain("0:42");
	const outreachBefore = rowOf(view.container, "Outreach");

	view.rerender(
		list([
			run("Research", {
				status: "failed",
				reason: "The source did not answer",
				endedAt: 1_780_000_042_000,
				metrics: {
					...research.metrics,
					wallMs: 42_000,
				},
			}),
			outreach,
		]),
	);

	expect(rowOf(view.container, "Research")).toContain(
		"The source did not answer",
	);
	expect(rowOf(view.container, "Research")).toContain("42s");
	expect(rowOf(view.container, "Outreach")).toBe(outreachBefore);
});

test("the rows follow the order of a new reply", () => {
	const research = run("Research", {});
	const outreach = run("Outreach", {});
	const view = render(list([research, outreach]));
	expect(titles(view.container)).toEqual(["Research", "Outreach"]);

	view.rerender(list([outreach, research]));

	expect(titles(view.container)).toEqual(["Outreach", "Research"]);
});
