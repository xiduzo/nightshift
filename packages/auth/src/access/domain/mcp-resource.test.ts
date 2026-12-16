import { describe, expect, test } from "bun:test";
import {
	MCP_CONSENT_PAGE,
	MCP_LOGIN_PAGE,
	mcpPageOf,
	mcpResourceOf,
} from "./mcp-resource";

describe("the MCP resource", () => {
	test("is the /mcp path of the public address, whatever path the address has", () => {
		expect(mcpResourceOf("https://nightshift.example.com")).toBe(
			"https://nightshift.example.com/mcp",
		);
		expect(mcpResourceOf("https://nightshift.example.com/api/auth")).toBe(
			"https://nightshift.example.com/mcp",
		);
		expect(mcpResourceOf("http://localhost:3000")).toBe(
			"http://localhost:3000/mcp",
		);
	});

	test("its sign-in and consent pages are pages of the web app", () => {
		expect(mcpPageOf(MCP_LOGIN_PAGE, "https://app.example.com")).toBe(
			"https://app.example.com/login",
		);
		expect(mcpPageOf(MCP_CONSENT_PAGE, "http://localhost:3001/")).toBe(
			"http://localhost:3001/connect",
		);
	});
});
