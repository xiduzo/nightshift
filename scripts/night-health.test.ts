import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { healthCheck } from "./night-health";

function selfSigned(name: string): { cert: string; key: string } {
	const dir = mkdtempSync(join(tmpdir(), "nightshift-night-"));
	try {
		const made = Bun.spawnSync([
			Bun.which("openssl") ?? "openssl",
			"req",
			"-x509",
			"-newkey",
			"rsa:2048",
			"-nodes",
			"-keyout",
			join(dir, "key.pem"),
			"-out",
			join(dir, "cert.pem"),
			"-days",
			"2",
			"-subj",
			`/CN=${name}`,
			"-addext",
			`subjectAltName=DNS:${name}`,
		]);
		if (made.exitCode !== 0) throw new Error(made.stderr.toString());
		return {
			cert: readFileSync(join(dir, "cert.pem"), "utf8"),
			key: readFileSync(join(dir, "key.pem"), "utf8"),
		};
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

async function answers(
	tls: { cert: string; key: string },
	trusted: string,
): Promise<boolean> {
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		tls,
		fetch: () => new Response("ok"),
	});
	try {
		const check = healthCheck(String(server.port), trusted);
		const response = await fetch(check.url, {
			...(check.tls ? { tls: check.tls } : {}),
		});
		return response.ok;
	} catch {
		return false;
	} finally {
		server.stop(true);
	}
}

describe("the watchdog's health check", () => {
	test("without a certificate, it asks plain http", () => {
		expect(healthCheck("3000", null)).toEqual({
			url: "http://127.0.0.1:3000/health",
		});
	});

	test.skipIf(!Bun.which("openssl"))(
		"with a certificate, it trusts that certificate and keeps verification on",
		async () => {
			const own = selfSigned("studio.local");
			const check = healthCheck("3000", own.cert);
			expect(check.url).toBe("https://127.0.0.1:3000/health");
			expect(check.tls).toEqual({ ca: own.cert, serverName: "studio.local" });
			expect(await answers(own, own.cert)).toBe(true);
		},
	);

	test.skipIf(!Bun.which("openssl"))(
		"a server with another certificate fails the check",
		async () => {
			const own = selfSigned("studio.local");
			const stranger = selfSigned("studio.local");
			expect(await answers(stranger, own.cert)).toBe(false);
		},
	);
});
