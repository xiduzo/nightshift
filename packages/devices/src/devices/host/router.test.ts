import { describe, expect, spyOn, test } from "bun:test";
import { RoleRefusal } from "@nightshift/auth";
import { HostUnreachableError } from "@nightshift/engine";
import { FAILURE_MESSAGE, Refusal } from "@nightshift/refusal";
import { createRouterClient, ORPCError } from "@orpc/server";

import { admitEvery } from "../../testing";
import { type HostPeerContext, hostRouter } from "./adapters/in/host-router";

async function errorOf(thrown: Error): Promise<ORPCError<string, unknown>> {
	const context = {
		deviceKey: {
			keyId: "key-1",
			deviceId: "device-1",
			personId: "person-1",
			permissions: { relay: ["serve"] },
		},
		deviceVersion: null,
		exchange: {
			reachable: async () => {
				throw thrown;
			},
		},
		devices: { admit: admitEvery() },
		phones: {},
	} as unknown as HostPeerContext;
	const host = createRouterClient(hostRouter, { context });
	const error = await host.devices.reachable({ deviceId: "device-2" }).then(
		() => null,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(ORPCError);
	return error as ORPCError<string, unknown>;
}

describe("the Host's start of a test run (ADR 27)", () => {
	function testHost() {
		const taken: unknown[] = [];
		const context = {
			deviceKey: {
				keyId: "key-1",
				deviceId: "device-1",
				personId: "person-1",
				permissions: { sync: ["push"] },
			},
			exchange: {
				startTest: async (_caller: unknown, input: unknown) => {
					taken.push(input);
					return { runId: "run-1" };
				},
			},
			devices: { admit: admitEvery() },
			phones: {},
		} as unknown as HostPeerContext;
		return { host: createRouterClient(hostRouter, { context }), taken };
	}

	const marks = {
		pinned: { fetch: { runId: "run-earlier", stepId: "step-1" } },
		skipped: { approve: "send" },
	};
	const start = {
		spaceId: "space-1",
		projectId: "project-1",
		flowName: "watch",
		test: marks,
	};

	test("hands a saved flow's start to the exchange with its pins as refs and its skips", async () => {
		const { host, taken } = testHost();
		expect(await host.sync.startTest(start)).toEqual({ runId: "run-1" });
		expect(taken).toEqual([start]);
	});

	test("takes no start without pins and skips, no quick run, and no more than 50 marks", async () => {
		const { host, taken } = testHost();
		const { test: _marks, ...plain } = start;
		const many = Object.fromEntries(
			Array.from({ length: 51 }, (_, i) => [`node-${i}`, "pass"]),
		);
		for (const input of [
			plain,
			{ ...plain, flowName: undefined, flow: { nodes: [] }, test: marks },
			{ ...start, test: { skipped: many } },
		]) {
			const error = await host.sync.startTest(input as never).then(
				() => null,
				(e: unknown) => e,
			);
			expect(error).toMatchObject({ code: "BAD_REQUEST" });
		}
		expect(taken).toEqual([]);
	});
});

describe("the Host's errors on the wire", () => {
	test("a refusal is a BAD_REQUEST with its words, whatever its kind, and its kind beside them", async () => {
		for (const kind of ["forbidden", "not-found", "conflict"] as const) {
			const error = await errorOf(new Refusal(kind, "Words for people."));
			expect(error).toMatchObject({
				code: "BAD_REQUEST",
				message: "Words for people.",
				data: { kind },
			});
		}
	});

	test("a refusal of kind not-found never travels as NOT_FOUND: that code means an older Host", async () => {
		const error = await errorOf(new Refusal("not-found", "No such run."));
		expect(error.code).toBe("BAD_REQUEST");
		expect(error.status).toBe(400);
		expect(error.data).toEqual({ kind: "not-found" });
	});

	test("a Host out of reach keeps its own code", async () => {
		const error = await errorOf(new HostUnreachableError());
		expect(error).toMatchObject({ code: "HOST_UNREACHABLE", status: 503 });
	});

	test("a RoleRefusal is FORBIDDEN with its words, never a BAD_REQUEST", async () => {
		const refusal = new RoleRefusal();
		const error = await errorOf(refusal);
		expect(error.code).toBe("FORBIDDEN");
		expect(error.status).toBe(403);
		expect(error.message).toBe(refusal.message);
	});

	test("a failure is plain words, and the Host logs its details", async () => {
		const failure = new TypeError("Cannot read properties of undefined");
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			const error = await errorOf(failure);
			expect(error).toMatchObject({
				code: "INTERNAL_SERVER_ERROR",
				message: FAILURE_MESSAGE,
			});
			expect(logged).toHaveBeenCalledWith(
				"[host] devices.reachable failed:",
				failure,
			);
		} finally {
			logged.mockRestore();
		}
	});
});
