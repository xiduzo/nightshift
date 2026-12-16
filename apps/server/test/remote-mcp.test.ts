import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codeNow, secretOf } from "@nightshift/auth/testing";

import { type Daemon, startDaemon, stopDaemon } from "./test-daemons";

const root = mkdtempSync(join(tmpdir(), "nightshift-remote-mcp-"));
let host: Daemon;

const EMAIL = "colleague@example.com";
const PASSWORD = "a-long-password";
const ELSEWHERE = { "cf-connecting-ip": "203.0.113.30" };
const WEB = "http://localhost:3001";
const CALLBACK = "http://localhost:4567/callback";

type Jar = { cookie: string };

function keep(jar: Jar, response: Response) {
	const entries = new Map(
		jar.cookie
			.split("; ")
			.filter(Boolean)
			.map((c) => {
				const [name, ...value] = c.split("=");
				return [name ?? "", value.join("=")] as const;
			}),
	);
	for (const set of response.headers.getSetCookie()) {
		const [pair] = set.split(";");
		const [name, ...value] = (pair ?? "").split("=");
		if (!name) continue;
		if (/max-age=0/i.test(set)) entries.delete(name);
		else entries.set(name, value.join("="));
	}
	jar.cookie = [...entries].map(([k, v]) => `${k}=${v}`).join("; ");
}

function browser() {
	const jar: Jar = { cookie: "" };
	return {
		jar,
		async auth(path: string, body?: unknown) {
			const response = await fetch(`${host.url}/api/auth${path}`, {
				method: body === undefined ? "GET" : "POST",
				redirect: "manual",
				headers: {
					"content-type": "application/json",
					accept: "application/json",
					origin: WEB,
					cookie: jar.cookie,
					...ELSEWHERE,
				},
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
			});
			keep(jar, response);
			return response;
		},
	};
}

function mcpCall(token: string | null, body: unknown) {
	return fetch(`${host.url}/mcp`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2025-06-18",
			...(token ? { authorization: `Bearer ${token}` } : {}),
			...ELSEWHERE,
		},
		body: JSON.stringify(body),
	});
}

async function rpcResult(response: Response): Promise<unknown> {
	const text = await response.text();
	const data = text.startsWith("{")
		? text
		: (text
				.split("\n")
				.find((line) => line.startsWith("data:"))
				?.slice(5) ?? "null");
	return JSON.parse(data);
}

const INITIALIZE = {
	jsonrpc: "2.0",
	id: 1,
	method: "initialize",
	params: {
		protocolVersion: "2025-06-18",
		capabilities: {},
		clientInfo: { name: "test", version: "1" },
	},
};

let secret: string;

beforeAll(async () => {
	host = await startDaemon(root, "host", {
		NIGHTSHIFT_HOST: "on",
		NIGHTSHIFT_REQUIRE_TWO_FACTOR: "on",
	});
	await host.client.spaces.create({ name: "Platform" });
	const invitationId = (
		await host.client.members.invite({ email: EMAIL, role: "member" })
	).id;
	const b = browser();
	await b.auth("/sign-up/email", {
		name: "Colleague",
		email: EMAIL,
		password: PASSWORD,
		invitationId,
	});
	const enabled = await b.auth("/two-factor/enable", { password: PASSWORD });
	secret = secretOf(((await enabled.json()) as { totpURI: string }).totpURI);
	await b.auth("/two-factor/verify-totp", { code: codeNow(secret) });
}, 90_000);

afterAll(async () => {
	await stopDaemon(host);
	rmSync(root, { recursive: true, force: true });
});

describe("the MCP server of a Host", () => {
	test("without a token it points the client at its sign-in", async () => {
		const refused = await mcpCall(null, INITIALIZE);
		expect(refused.status).toBe(401);
		expect(refused.headers.get("www-authenticate")).toContain(
			"resource_metadata=",
		);

		const resource = await fetch(
			`${host.url}/.well-known/oauth-protected-resource/mcp`,
		);
		expect(resource.ok).toBe(true);
		expect(await resource.json()).toMatchObject({
			resource: `${host.url}/mcp`,
			authorization_servers: [expect.any(String)],
		});
	});

	test("a person signs in with a password and a code, allows the client, and uses the tools as themselves", async () => {
		const resource = (await (
			await fetch(`${host.url}/.well-known/oauth-protected-resource/mcp`)
		).json()) as { authorization_servers: string[] };
		const issuer = new URL(resource.authorization_servers[0] ?? "");
		const metadata = (await (
			await fetch(
				`${issuer.origin}/.well-known/oauth-authorization-server${issuer.pathname.replace(/\/$/, "")}`,
			)
		).json()) as {
			authorization_endpoint: string;
			token_endpoint: string;
			registration_endpoint: string;
			code_challenge_methods_supported: string[];
		};
		expect(metadata.code_challenge_methods_supported).toContain("S256");

		const registered = await fetch(metadata.registration_endpoint, {
			method: "POST",
			headers: { "content-type": "application/json", ...ELSEWHERE },
			body: JSON.stringify({
				client_name: "Test agent",
				redirect_uris: [CALLBACK],
				token_endpoint_auth_method: "none",
				grant_types: ["authorization_code", "refresh_token"],
				response_types: ["code"],
			}),
		});
		expect(registered.status).toBeLessThan(300);
		const { client_id: clientId } = (await registered.json()) as {
			client_id: string;
		};

		const verifier = randomBytes(32).toString("base64url");
		const challenge = createHash("sha256").update(verifier).digest("base64url");
		const authorize = new URL(metadata.authorization_endpoint);
		authorize.search = new URLSearchParams({
			response_type: "code",
			client_id: clientId,
			redirect_uri: CALLBACK,
			code_challenge: challenge,
			code_challenge_method: "S256",
			scope: "nightshift offline_access",
			state: "state-1",
			resource: `${host.url}/mcp`,
		}).toString();
		const b = browser();
		const toLogin = await fetch(authorize, {
			redirect: "manual",
			headers: { ...ELSEWHERE },
		});
		const login = new URL(toLogin.headers.get("location") ?? "");
		expect(login.origin + login.pathname).toBe(`${WEB}/login`);
		const oauthQuery = login.search.slice(1);

		const password = await b.auth("/sign-in/email", {
			email: EMAIL,
			password: PASSWORD,
			oauth_query: oauthQuery,
		});
		expect(await password.json()).toMatchObject({ twoFactorRedirect: true });

		const code = await b.auth("/two-factor/verify-totp", {
			code: codeNow(secret),
			oauth_query: oauthQuery,
		});
		const toConsent = (await code.json()) as { url: string };
		const consent = new URL(toConsent.url);
		expect(consent.origin + consent.pathname).toBe(`${WEB}/connect`);

		const allowed = await b.auth("/oauth2/consent", {
			accept: true,
			oauth_query: consent.search.slice(1),
		});
		const back = new URL(((await allowed.json()) as { url: string }).url);
		expect(back.origin + back.pathname).toBe(CALLBACK);
		expect(back.searchParams.get("state")).toBe("state-1");

		const tokens = await fetch(metadata.token_endpoint, {
			method: "POST",
			headers: {
				"content-type": "application/x-www-form-urlencoded",
				...ELSEWHERE,
			},
			body: new URLSearchParams({
				grant_type: "authorization_code",
				code: back.searchParams.get("code") ?? "",
				redirect_uri: CALLBACK,
				client_id: clientId,
				code_verifier: verifier,
				resource: `${host.url}/mcp`,
			}),
		});
		expect(tokens.ok).toBe(true);
		const { access_token: token, refresh_token: refresh } =
			(await tokens.json()) as { access_token: string; refresh_token: string };
		expect(refresh).toEqual(expect.any(String));

		const initialized = await mcpCall(token, INITIALIZE);
		expect(initialized.status).toBe(200);
		expect(await rpcResult(initialized)).toMatchObject({
			result: { serverInfo: { name: "nightshift" } },
		});

		const listed = await rpcResult(
			await mcpCall(token, {
				jsonrpc: "2.0",
				id: 2,
				method: "tools/call",
				params: { name: "list_projects", arguments: {} },
			}),
		);
		expect(listed).toMatchObject({
			result: {
				content: [{ type: "text", text: "Night Shift has no projects yet." }],
			},
		});
		expect(listed).not.toMatchObject({ result: { isError: true } });

		const other = await mcpCall(`${token.slice(0, -4)}AAAA`, INITIALIZE);
		expect(other.status).toBe(401);
	}, 60_000);
});
