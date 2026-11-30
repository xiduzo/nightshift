import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:tls";
import { Refusal } from "@nightshift/refusal";

export type HostCertificate = {
	pem: string;
	fingerprint: string;
	trusted: boolean;
};

export function certificateFingerprint(pem: string): string {
	return new X509Certificate(pem).fingerprint256;
}

function notAnswering(address: string): string {
	return `${address} does not answer. Check the address, and that the Host is online.`;
}

export async function hostCertificate(
	address: string,
): Promise<HostCertificate | null> {
	const url = new URL(address);
	if (url.protocol !== "https:") return null;
	const port = Number(url.port || 443);
	const host = url.hostname.replace(/^\[|\]$/g, "");
	return new Promise((resolve, reject) => {
		const socket = connect(
			{
				host,
				port,
				servername: isIp(host) ? undefined : host,
				rejectUnauthorized: false,
			},
			() => {
				const peer = socket.getPeerCertificate(true);
				socket.end();
				if (!peer?.raw) {
					reject(
						new Refusal(
							"conflict",
							`${address} sent no certificate. Check the address of the Host.`,
						),
					);
					return;
				}
				const pem = toPem(peer.raw);
				resolve({
					pem,
					fingerprint: certificateFingerprint(pem),
					trusted: socket.authorized,
				});
			},
		);
		socket.setTimeout(10_000, () => {
			socket.destroy();
			reject(new Refusal("unavailable", notAnswering(address)));
		});
		socket.on("error", (error) => {
			reject(
				new Refusal("unavailable", notAnswering(address), { cause: error }),
			);
		});
	});
}

export function pinnedFetch(certificate: string | null): typeof fetch {
	if (!certificate) return fetch;
	const ca = certificate;
	const pinned = (input: string | URL | Request, init?: RequestInit) =>
		fetch(input, { ...init, tls: { ca } });
	return Object.assign(pinned, { preconnect: fetch.preconnect });
}

export function pinnedWebSocket(
	certificate: string | null,
): new (
	url: string | URL,
	protocols?: string | string[],
) => WebSocket {
	if (!certificate) return WebSocket;
	const ca = certificate;
	const BunWebSocket = WebSocket as unknown as new (
		url: string | URL,
		options: { protocols?: string | string[]; tls: { ca: string } },
	) => WebSocket;
	return class PinnedWebSocket extends BunWebSocket {
		constructor(url: string | URL, protocols?: string | string[]) {
			super(url, {
				...(protocols ? { protocols } : {}),
				tls: { ca },
			});
		}
	};
}

function toPem(der: Buffer): string {
	const base64 =
		der
			.toString("base64")
			.match(/.{1,64}/g)
			?.join("\n") ?? "";
	return `-----BEGIN CERTIFICATE-----\n${base64}\n-----END CERTIFICATE-----\n`;
}

function isIp(host: string): boolean {
	return /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":");
}

export function ownCertificate(env: {
	NIGHTSHIFT_TLS_CERT?: string;
	NIGHTSHIFT_TLS_KEY?: string;
}): { cert: string; key: string; fingerprint: string } | null {
	if (!env.NIGHTSHIFT_TLS_CERT || !env.NIGHTSHIFT_TLS_KEY) return null;
	const cert = readFileSync(env.NIGHTSHIFT_TLS_CERT, "utf8");
	const key = readFileSync(env.NIGHTSHIFT_TLS_KEY, "utf8");
	return { cert, key, fingerprint: certificateFingerprint(cert) };
}
