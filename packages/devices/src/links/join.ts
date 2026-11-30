import { isLoopbackHost } from "@nightshift/engine";
import { isHostAddress } from "@nightshift/engine/settings";
import { Refusal } from "@nightshift/refusal";
import { now } from "@nightshift/time";
import {
	hostAnswer,
	ODD_HOST_ANSWER,
	pairingRedeemedSchema,
	pairingStartSchema,
} from "../contract";
import { hostCertificate } from "../reach";
import { pause } from "./backoff";
import { DEV_STAYS_LOCAL, isLocalAddress } from "./dev-link";
import { hostClient } from "./host-client";
import {
	type DeviceKeyStore,
	type HostLink,
	type HostLinks,
	type HostRole,
	SECOND_HOME,
} from "./host-links";
import type { JoinProgress } from "./types";

export type JoinDeps = {
	self: { id: string; name: string; platform: string };
	links: Pick<HostLinks, "home" | "save">;
	keys: DeviceKeyStore;
	started(link: HostLink, key: string): void | Promise<void>;
	identity?: {
		machine: string | null;
		keysOf(deviceId: string): Promise<DeviceKeyStore>;
		adopt(deviceId: string, walkerSeq: number): Promise<void>;
	};
	localOnly?: boolean;
	sleep?(ms: number, signal?: AbortSignal): Promise<void>;
};

export async function* joinHost(
	deps: JoinDeps,
	input: { url: string; role: HostRole },
	signal?: AbortSignal,
): AsyncGenerator<JoinProgress> {
	const address = hostOrigin(input.url);
	if (deps.localOnly && !isLocalAddress(address)) {
		throw new Refusal("conflict", DEV_STAYS_LOCAL);
	}
	if (input.role === "home") {
		const home = await deps.links.home();
		if (home && !home.addresses.includes(address)) {
			throw new Refusal("conflict", SECOND_HOME);
		}
	}

	const certificate = await hostCertificate(address);
	const pinned = certificate && !certificate.trusted ? certificate : null;
	const host = hostClient(address, { certificate: pinned?.pem ?? null });

	const started = await host.pairing
		.start(
			{
				deviceId: deps.self.id,
				name: deps.self.name,
				platform: deps.self.platform,
				home: input.role === "home",
				...(input.role === "home" && deps.identity?.machine
					? { machine: deps.identity.machine }
					: {}),
			},
			{ signal },
		)
		.catch((error: unknown) => {
			throw certificateError(error) ?? error;
		});
	const code = hostAnswer(pairingStartSchema, started);
	yield {
		kind: "code",
		userCode: code.userCode,
		verificationUri: hostPage(code.verificationUri, address),
		verificationUriComplete: hostPage(code.verificationUriComplete, address),
		fingerprint: pinned?.fingerprint ?? null,
		expiresAt: now() + code.expiresIn * 1000,
	};

	const sleep = deps.sleep ?? pause;
	let interval = code.interval * 1000;
	while (true) {
		await sleep(interval, signal);
		if (signal?.aborted) throw new Error("The pairing was stopped.");
		const answer = hostAnswer(
			pairingRedeemedSchema,
			await host.pairing.redeem(
				{
					deviceCode: code.deviceCode,
					deviceId: deps.self.id,
					home: input.role === "home",
					address,
				},
				{ signal },
			),
		);
		switch (answer.status) {
			case "pending":
				continue;
			case "slow-down":
				interval += 5_000;
				continue;
			case "denied":
				throw new Refusal("forbidden", "The pairing was declined on the Host.");
			case "expired":
				throw new Refusal(
					"conflict",
					"The code expired. Run the pairing again.",
				);
			case "joined": {
				if (input.role === "guest" && answer.deviceId !== deps.self.id) {
					throw new Refusal("unavailable", ODD_HOST_ANSWER);
				}
				const adopted =
					deps.identity && answer.deviceId !== deps.self.id
						? answer.deviceId
						: null;
				const keys =
					adopted !== null && deps.identity
						? await deps.identity.keysOf(adopted)
						: deps.keys;
				await keys.set(answer.host.id, answer.key);
				const addresses = [...answer.host.addresses];
				if (!addresses.includes(address)) addresses.push(address);
				const link = await deps.links.save({
					hostId: answer.host.id,
					name: answer.host.name,
					addresses,
					certificate: pinned?.pem ?? null,
					fingerprint: pinned?.fingerprint ?? null,
					role: input.role,
					personId: answer.personId,
					keyStore: keys.kind,
				});
				if (adopted !== null) {
					await deps.identity?.adopt(adopted, answer.walkerSeq);
				} else await deps.started(link, answer.key);
				yield {
					kind: "joined",
					hostId: link.hostId,
					hostName: link.name,
					role: link.role,
					hostAdmin: answer.hostAdmin,
					...(adopted !== null ? { restart: true } : {}),
				};
				return;
			}
		}
	}
}

export function hostOrigin(url: string): string {
	const trimmed = url.trim();
	const withScheme = /^[a-z]+:\/\//i.test(trimmed)
		? trimmed
		: `https://${trimmed}`;
	if (!isHostAddress(withScheme)) {
		throw new Refusal(
			"invalid",
			"Use the Host's https:// address, for example https://studio.example.com.",
		);
	}
	return new URL(withScheme).origin;
}

export function hostPage(page: string, address: string): string | null {
	let url: URL;
	try {
		url = new URL(page);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") return null;
	const remote = !isLoopbackHost(new URL(address).hostname);
	if (remote && isLoopbackHost(url.hostname)) return null;
	return url.toString();
}

function certificateError(error: unknown): Error | null {
	const codes = [error, (error as { cause?: unknown } | null)?.cause].map(
		(e) => (e as { code?: unknown } | null)?.code,
	);
	const tls = codes.some(
		(code) =>
			typeof code === "string" &&
			/CERT|ISSUER|SELF_SIGNED|LEAF_SIGNATURE/.test(code),
	);
	if (!tls) return null;
	return new Refusal(
		"conflict",
		"This computer cannot check the certificate of the Host. Give the Host a certificate from a public authority, or one it signs itself.",
	);
}
