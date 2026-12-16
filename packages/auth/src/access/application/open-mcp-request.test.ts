import { describe, expect, test } from "bun:test";
import { Refusal } from "@nightshift/refusal";
import {
	inMemoryAccessPorts,
	inMemoryPersonSessions,
} from "../adapters/out/in-memory-neighbours";
import { MCP_SIGNED_OUT } from "../domain/mcp-resource";
import { OPEN_HOST } from "../host-access";
import { openMcpRequest } from "./open-mcp-request";

const TWO_FACTOR_HOST = { requireTwoFactor: true };

function mcpPorts() {
	const ports = inMemoryAccessPorts();
	const personSessions = inMemoryPersonSessions(ports.sessionReader);
	return { ...ports, personSessions };
}

describe("openMcpRequest", () => {
	test("a token of a Person opens a request as that Person, never as this computer", async () => {
		const ports = mcpPorts();
		const access = await openMcpRequest(ports)({
			personId: "bob",
			policy: OPEN_HOST,
		});
		expect(access.session?.user.id).toBe("bob");
		expect(access.spaceId).toBe("personal-bob");
		expect(ports.personSessions.asked).toEqual(["bob"]);
	});

	test("a token that names nobody is refused as signed out", async () => {
		const ports = mcpPorts();
		const opened = openMcpRequest(ports)({ personId: null, policy: OPEN_HOST });
		await expect(opened).rejects.toBeInstanceOf(Refusal);
		await expect(opened).rejects.toThrow(MCP_SIGNED_OUT);
		expect(ports.personSessions.asked).toEqual([]);
	});

	test("a session of another Person is refused", async () => {
		const ports = mcpPorts();
		const opened = openMcpRequest({
			...ports,
			personSessions: {
				headersOf: async () => ports.sessionReader.signIn("eve"),
			},
		})({ personId: "bob", policy: OPEN_HOST });
		await expect(opened).rejects.toThrow(MCP_SIGNED_OUT);
	});

	test("a Host that asks for two-factor sign-in refuses a Person without it", async () => {
		const ports = mcpPorts();
		const opened = openMcpRequest(ports)({
			personId: "bob",
			policy: TWO_FACTOR_HOST,
		});
		await expect(opened).rejects.toMatchObject({ kind: "forbidden" });
	});

	test("a Host that asks for two-factor sign-in lets a Person with it in", async () => {
		const ports = mcpPorts();
		const access = await openMcpRequest({
			...ports,
			personSessions: {
				headersOf: async (personId) =>
					ports.sessionReader.signIn(personId, { twoFactorEnabled: true }),
			},
		})({ personId: "bob", policy: TWO_FACTOR_HOST });
		expect(access.hostAccess.allowed).toBe(true);
	});
});
