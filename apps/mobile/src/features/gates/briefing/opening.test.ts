/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { OpenGate } from "@nightshift/client";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

import { gateScreenView, type OpeningRead, readSinceOpening } from "./opening";

const gate = (runId: string, stepId: string) =>
	({ runId, stepId, question: "Ship it?" }) as unknown as OpenGate;

const OTHER = gate("r1", "a");
const TAPPED = gate("r3", "c");
const KEY = ["gates", "list"];

function openScreenOnCachedInbox(failing = false) {
	const reads: {
		resolve: (open: OpenGate[]) => void;
		reject: (error: Error) => void;
	}[] = [];
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	queryClient.setQueryData(KEY, [OTHER]);
	const inbox = new QueryObserver<OpenGate[]>(queryClient, {
		queryKey: KEY,
		staleTime: Number.POSITIVE_INFINITY,
		queryFn: () =>
			new Promise<OpenGate[]>((resolve, reject) => {
				reads.push({ resolve, reject });
			}),
	});
	const stop = inbox.subscribe(() => {});
	void inbox.refetch({ cancelRefetch: false });
	const found = () =>
		inbox
			.getCurrentResult()
			.data?.some((one) => one.runId === "r3" && one.stepId === "c") ?? false;
	let opening: OpeningRead = found() ? "read" : "reading";
	const done = readSinceOpening({
		readingAtOpen: inbox.getCurrentResult().isFetching,
		read: () => inbox.refetch({ cancelRefetch: false }),
		holds: (open) => open.some((one) => one.runId === "r3"),
	}).then((read) => {
		opening = read;
	});
	const view = () => gateScreenView({ found: found(), opening });
	const land = async (at: number, open: OpenGate[]) => {
		if (failing) reads[at]?.reject(new Error("offline"));
		else reads[at]?.resolve(open);
		await Bun.sleep(0);
	};
	return { reads, view, land, done, stop };
}

describe("the Gate screen opened from a push before its Gate is in the inbox", () => {
	test("shows the loading state while the Gate is read, then the Gate, never that it does not wait", async () => {
		const screen = openScreenOnCachedInbox();
		expect(screen.view()).toBe("loading");
		await screen.land(0, [OTHER, TAPPED]);
		expect(screen.view()).toBe("briefing");
		await screen.done;
		expect(screen.reads).toHaveLength(1);
		expect(screen.view()).toBe("briefing");
		screen.stop();
	});

	test("says the Gate does not wait only after a read that started after it opened finds no Gate", async () => {
		const screen = openScreenOnCachedInbox();
		await screen.land(0, [OTHER]);
		expect(screen.view()).toBe("loading");
		expect(screen.reads).toHaveLength(2);
		await screen.land(1, [OTHER]);
		await screen.done;
		expect(screen.view()).toBe("closed");
		screen.stop();
	});

	test("says the Gate did not load when the read fails", async () => {
		const screen = openScreenOnCachedInbox(true);
		await screen.land(0, []);
		expect(screen.view()).toBe("loading");
		await screen.land(1, []);
		await screen.done;
		expect(screen.view()).toBe("failed");
		screen.stop();
	});
});
