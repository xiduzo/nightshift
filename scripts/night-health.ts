import { X509Certificate } from "node:crypto";

export type HealthCheck = {
	url: string;
	tls?: { ca: string; serverName?: string };
};

function dnsName(cert: string): string | undefined {
	const names = new X509Certificate(cert).subjectAltName ?? "";
	return names
		.split(",")
		.map((name) => name.trim())
		.find((name) => name.startsWith("DNS:"))
		?.slice("DNS:".length);
}

export function healthCheck(port: string, cert: string | null): HealthCheck {
	if (!cert) return { url: `http://127.0.0.1:${port}/health` };
	const serverName = dnsName(cert);
	return {
		url: `https://127.0.0.1:${port}/health`,
		tls: { ca: cert, ...(serverName ? { serverName } : {}) },
	};
}
