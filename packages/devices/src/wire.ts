import { systemGitHubCli } from "@nightshift/engine";
import { profileChoice, wireCopies } from "@nightshift/engine/settings";
import { OFFLINE_AFTER_MS } from "./contract";
import { wireMembership } from "./devices";
import type { DevicesDeps, DevicesRuntime } from "./devices-runtime";
import { letGo, takeOver } from "./handover";
import { createHostLinks, deviceKeyStore, shareOnDemand } from "./links";
import { listenHostname, ownCertificate, parseListen, reachFor } from "./reach";
import { createRelay, createWorkRelay } from "./relay";
import { wireDevices, wireHost, wireHostExchange } from "./wire-host";
import { wireLinks } from "./wire-links";
import { engineOffersOf, wireOffers } from "./wire-offers";
import { createPeerEngine } from "./wire-peers-engine";
import { wireSecretCalls, wireSecrets } from "./wire-secrets";
import { servedCalls } from "./work";

export function startDevices(deps: DevicesDeps): Promise<DevicesRuntime> {
	const before = deps.kept.nightshiftDevicesStart;
	const start = (before ?? Promise.resolve()).then(() => startNow(deps));
	deps.kept.nightshiftDevicesStart = start.then(
		() => {},
		() => {},
	);
	return start;
}

async function startNow(deps: DevicesDeps): Promise<DevicesRuntime> {
	const { db, self, local } = deps;
	const reach = reachFor(deps.settings.current());
	const listen = parseListen(deps.env.NIGHTSHIFT_LISTEN);
	const certificate = ownCertificate(deps.env);
	const fingerprint = certificate?.fingerprint ?? null;
	const devicesPage = new URL("/devices", deps.env.CORS_ORIGIN).toString();
	const hostLinks = createHostLinks(db);
	const keysOf = (deviceId: string) =>
		deviceKeyStore({ dataDir: deps.dataDir, deviceId, ...deps.keyStore });
	const keyStore = await keysOf(self.id);
	const localOnly = deps.dev === true && deps.devLinkHost !== true;
	const machine = deps.machine ?? null;

	const handover = await takeOver(deps.kept);

	function keptFor(hostId: string) {
		let kept = handover.hosts.get(hostId);
		if (!kept) {
			kept = { applied: new Map(), served: servedCalls() };
			handover.hosts.set(hostId, kept);
		}
		return kept;
	}

	const copies = wireCopies({ db, documents: deps.documents }).forDevice(
		self.id,
	);

	const relay = createRelay({
		engine: () => engine,
		registry: () => engine.devices,
		links: () => links,
		flows: deps.flows,
	});

	const { ownOffers, mayUseOffers } = engineOffersOf(deps);
	const engine = createPeerEngine(
		{
			db,
			walkerId: self.id,
			device: local,
			stepMarks: deps.stepMarks,
			dataDir: deps.dataDir,
			archive: deps.archive,
			settings: () => deps.settings.run(),
			profileFor: (ref) => deps.profiles.settingsFor(ref),
			spaceDocuments: deps.spaces,
			flowDocuments: deps.flows,
			scheduler: deps.scheduler,
			github: systemGitHubCli(),
			...(deps.usage ? { usage: deps.usage } : {}),
			...(deps.secret ? { secret: deps.secret } : {}),
			...(deps.moveRows ? { moveRows: deps.moveRows } : {}),
			...(deps.projectsMoved ? { projectsMoved: deps.projectsMoved } : {}),
			work: createWorkRelay({
				hub: handover.hub,
				engine: () => engine,
				links: () => links,
			}),
			relay,
			ownOffers,
			ownProfiles: () => deps.profiles.list().map(profileChoice),
			isHost: () => host.isHost(),
			copies,
			offerUse: handover.offerUse,
			presence: handover.presence,
			mayUseOffers,
		},
		deps.internals?.engine,
	);

	const host = wireHost(deps, engine, { devicesPage, fingerprint, handover });
	const hostExchange = wireHostExchange(deps, engine, handover);
	const offers = wireOffers(deps, engine);
	const secretCalls = wireSecretCalls(deps, hostLinks);
	const links = wireLinks(deps, engine, {
		hostLinks,
		keys: keyStore,
		localOnly,
		machine,
		copies,
		keptFor,
		secretCalls,
		membership: () => membership,
	});
	shareOnDemand({
		documents: deps.documents,
		hostOf: (spaceId) => engine.hostSpaces.hostOf(spaceId),
		link: (hostId) => links.get(hostId),
	});
	const { membership, finishing } = wireMembership(deps, engine, {
		links,
		hostLinks,
		keys: keyStore,
		copies,
	});

	const presence = setInterval(() => {
		engine.devices.sweep(OFFLINE_AFTER_MS).catch((error) => {
			console.error("Device presence was not updated:", error);
		});
	}, deps.internals?.presenceMs ?? 5_000);
	presence.unref();

	handover.wake = (deviceId) => {
		engine.deviceBack(deviceId).catch((error) => {
			console.error("Steps that waited for a device were not woken:", error);
		});
	};
	handover.release = async () => {
		finishing.abort();
		clearInterval(presence);
		await links.close();
		await Promise.allSettled(
			[...handover.hosts.values()].flatMap(({ applied }) => [
				...applied.values(),
			]),
		);
		await letGo(engine);
	};
	deps.kept.nightshiftDevices = handover;

	await membership.beforeLinks();
	await links.start();

	const secrets = wireSecrets(deps, engine, {
		hostLinks,
		links: () => links,
		handover,
	});
	const devices = wireDevices(deps, engine, {
		host,
		links,
		hostLinks,
		secrets: secrets.ofDevices,
		keys: keyStore,
		machine,
		keysOf,
		localOnly,
		reach,
		fingerprint,
		copies,
		membership,
	});

	return {
		engine,
		host,
		devices,
		hostExchange,
		offers,
		reach,
		inStep: relay.inStep,
		personalSecrets: secrets.personalSecrets,
		projectSecrets: secrets.projectSecrets,
		serve: {
			hostname: listenHostname(reach, listen),
			...(certificate
				? { tls: { cert: certificate.cert, key: certificate.key } }
				: {}),
		},
	};
}
