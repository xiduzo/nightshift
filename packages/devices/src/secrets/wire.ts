import { ROLE_REFUSAL, roleAllows, wireSpaces } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import type { PersonalSecrets, ProjectSecrets } from "@nightshift/engine";
import type { WorkRelay, WorkReply, WorkRequest } from "../contract";
import type { DeviceLinks, HostLinks } from "../links";
import { wireCalls } from "./calls";
import { wireKept } from "./kept";
import {
	type OwnSecrets,
	type SecretMoves,
	type SecretMovesHost,
	wireMoves,
} from "./moves";
import { type PersonalSecretsHost, wirePersonal } from "./personal";
import { type ProjectSecretsHost, wireProjects } from "./projects";

export type SecretsDeps = {
	hostLinks: Pick<HostLinks, "home">;
	own: OwnSecrets | undefined;
	ownerId: string;
};

export type KeepDeps = {
	db: Database;
	secretsKey: string;
	selfId: string;
	links(): Pick<DeviceLinks, "get">;
	places: {
		spaceOf(projectId: string): Promise<string | null>;
		runPlace(
			runId: string,
		): Promise<{ walkerId: string; spaceId: string; projectId: string } | null>;
	};
	hostOf(spaceId: string): Promise<string | null>;
	devices: Parameters<ReturnType<typeof wireMoves>["relay"]>[0]["devices"];
	work: Pick<WorkRelay, "call" | "online"> & {
		placed(
			deviceId: string,
			run: { spaceId: string; projectId: string; runId: string },
		): boolean;
	};
	offersInto(deviceId: string, spaceId: string): Promise<boolean>;
};

export type KeptSecrets = {
	personalSecrets: PersonalSecrets;
	projectSecrets: ProjectSecrets;
	ofDevices: {
		personalSecrets: PersonalSecretsHost;
		projectSecrets: ProjectSecretsHost;
		secretMoves: SecretMovesHost;
		moves: SecretMoves;
	};
};

export type Secrets = {
	serve(
		request: WorkRequest,
		via: { hostId: string },
	): AsyncGenerator<WorkReply>;
	keep(deps: KeepDeps): KeptSecrets;
};

export function wireSecrets(deps: SecretsDeps): Secrets {
	const { ownerId } = deps;
	let linksOf: KeepDeps["links"] | undefined;
	const calls = wireCalls({
		hostLinks: deps.hostLinks,
		links: () => {
			if (!linksOf) throw new Error("The links to the Hosts are not made yet.");
			return linksOf();
		},
	});
	const moves = wireMoves({ calls, own: deps.own, ownerId });
	return {
		serve: moves.serve,
		keep(late) {
			linksOf = late.links;
			const { db } = late;
			const authSpaces = wireSpaces({ db });
			const kept = wireKept({ db, secretsKey: late.secretsKey });
			const personal = wirePersonal({
				store: kept.personal,
				calls,
				ownerId,
				selfId: late.selfId,
			});
			const projects = wireProjects({
				store: kept.projects,
				spaceStore: kept.spaces,
				calls,
				places: late.places,
				spaces: { hostOf: late.hostOf },
				members: {
					roleIn: (personId, spaceId) =>
						authSpaces.findRole({ personId, spaceId }),
					names: (personIds) =>
						authSpaces.members.listPersonNames({ ids: personIds }),
				},
				rules: {
					savesFlows: (role) => roleAllows(role, { flow: ["save"] }),
					refusalWords: () => ROLE_REFUSAL.message,
				},
				work: late.work,
				offers: { offersInto: late.offersInto },
				ownerId,
			});
			const relayed = moves.relay({
				devices: late.devices,
				work: late.work,
				selfId: late.selfId,
			});
			return {
				personalSecrets: personal.device,
				projectSecrets: projects.device,
				ofDevices: {
					personalSecrets: personal.host,
					projectSecrets: projects.host,
					secretMoves: relayed.host,
					moves: relayed.device,
				},
			};
		},
	};
}
