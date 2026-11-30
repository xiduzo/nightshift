import type { Permissions } from "@nightshift/auth";
import type {
	Device,
	PeerContext,
	PeerProjects,
	PlacedRun,
	RunRef,
	SpaceDocument,
	SpaceDocuments,
} from "@nightshift/engine";
import { isAgentProfile, type ProfileSettings } from "@nightshift/flows";
import { Refusal, wordsFor } from "@nightshift/refusal";
import type {
	WorkFor,
	WorkRelay,
	WorkReply,
	WorkRequest,
} from "../../../contract";
import { declaredCall, sessionRefusal } from "../domain/call-input";
import { createOfferUse, type OfferUse, offerKey } from "../domain/offer-use";
import {
	folderNamed,
	foreignIds,
	GIT_CALLS,
	isRunId,
	NEEDS_CLONE,
	NO_STARTER,
	offeredCallRefusal,
	offeredSession,
	runFoldersOf,
	snapshotsOf,
	worksIn,
} from "../domain/offered-call";
import type { OfferedSessions } from "../domain/offered-sessions";
import {
	type DeviceOffer,
	inForce,
	offerFor,
	spaceOffers,
} from "../domain/offers";

type SnapshotInput = Parameters<NonNullable<Device["snapshotWorktree"]>>[0];
type ChangesInput = Parameters<NonNullable<Device["worktreeChanges"]>>[0];

export type AdmitOfferedCallPorts = {
	selfOwnerId: () => Promise<string | null>;
	device: Device;
	documents: SpaceDocuments;
	hostOf(spaceId: string): Promise<string | null>;
	personInSpace(
		spaceId: string,
		personId: string | null,
	): Promise<string | null>;
	personOnHost(spaceId: string): Promise<string | null>;
	memberRole(document: SpaceDocument, personId: string): string | null;
	roleAllows(role: string, need: Permissions): boolean;
	projects: Pick<PeerProjects, "clonePath" | "find">;
	runFolders: PeerContext["runFolders"];
	worktreeOf(
		repoPath: string,
		shortId: string,
	): { worktreePath: string; branch: string };
	ownOffers?: () => readonly DeviceOffer[];
	profileFor?: (id: string) => ProfileSettings | null;
	sessions?: Pick<OfferedSessions, "relay">;
	use?: OfferUse;
	serve(
		device: Device,
		request: WorkRequest,
		signal: AbortSignal,
	): AsyncGenerator<WorkReply>;
	remote(
		relay: WorkRelay,
		device: { id: string; name: string },
		forRun: WorkFor,
	): Device;
};

export type CallVia = { hostId: string } | { keptHere: true };

const WALKED_HERE = { walkedHere: true } as const;

type Via = CallVia | typeof WALKED_HERE;

export type OfferAdmission = {
	serve(
		request: WorkRequest,
		via: CallVia,
		signal: AbortSignal,
	): AsyncGenerator<WorkReply>;
	deviceFor(
		run: Pick<PlacedRun, "id" | "spaceId" | "projectId" | "plan">,
	): Device;
	inForce(spaceId: string): Promise<DeviceOffer[]>;
	withdrawn(spaceId: string, profile: string): void;
};

export function admitOfferedCall(ports: AdmitOfferedCallPorts): OfferAdmission {
	const { device, documents } = ports;
	const { slots, calls } = ports.use ?? createOfferUse();

	async function offersHere(spaceId: string): Promise<DeviceOffer[]> {
		return inForce(
			ports.ownOffers?.() ?? [],
			spaceOffers(await documents.open(spaceId), device.id),
			spaceId,
		);
	}

	async function ownerHere(spaceId: string): Promise<string | null> {
		return ports.personInSpace(spaceId, await ports.selfOwnerId());
	}

	async function ownerVia(
		spaceId: string,
		via: Via,
	): Promise<string | null | undefined> {
		if ("walkedHere" in via) return ownerHere(spaceId);
		const hostOf = await ports.hostOf(spaceId);
		if ("hostId" in via) {
			return hostOf === via.hostId ? ports.personOnHost(spaceId) : undefined;
		}
		return hostOf === null ? ports.selfOwnerId() : undefined;
	}

	async function admit(
		request: WorkRequest,
		via: Via,
	): Promise<{ refusal: string } | { offers: DeviceOffer[] | null }> {
		const { spaceId, projectId, personId, runId, call } = request;
		const refuse = (refusal: string) => ({ refusal });
		if (!personId) return refuse(NO_STARTER);
		if (runId !== null && !isRunId(runId)) {
			return refuse("That is not the id of a run.");
		}
		const owner = await ownerVia(spaceId, via);
		if (owner === undefined) {
			return refuse(
				"This device does not take part in that Space through this Host.",
			);
		}
		const role = ports.memberRole(await documents.open(spaceId), personId);
		let offers: DeviceOffer[] | null = null;
		if (owner === personId) {
			if (!role || !ports.roleAllows(role, { run: ["start"] })) {
				return refuse("Your role in this Space does not let you start runs.");
			}
		} else {
			if (!role) {
				return refuse("This device runs steps for Members of this Space only.");
			}
			if (!ports.roleAllows(role, { offer: ["use"] })) {
				return refuse(
					"Your role in this Space does not let you use what others offer.",
				);
			}
			offers = await offersHere(spaceId);
			const refusal = offeredCallRefusal(call, device.name, offers);
			if (refusal !== null) return refuse(refusal);
		}
		if (!NEEDS_CLONE.has(call.kind)) return { offers };
		const own = await ownFolder(request);
		if ("refusal" in own) return own;
		const foreign = foreignIds(call, {
			runId,
			projectId,
			branch: own.branch,
		});
		if (foreign !== null) return refuse(foreign);
		const named = folderNamed(call);
		if (named && !worksIn(own.folder, named.cwd)) {
			return refuse("This device works only in the run's own folder.");
		}
		return { offers };
	}

	async function ownFolder(
		request: WorkRequest,
	): Promise<
		{ refusal: string } | { folder: string | null; branch: string | null }
	> {
		const { spaceId, projectId, runId, call } = request;
		const project = await ports.projects
			.find(projectId, spaceId)
			.catch(() => null);
		if (project?.folder === false) {
			if (GIT_CALLS.has(call.kind)) {
				return {
					refusal:
						"This project has no folder. Its runs work in a folder of their own, without git.",
				};
			}
			return {
				folder: runId === null ? null : ports.runFolders.path(runId),
				branch: null,
			};
		}
		if (call.kind === "runFolder") {
			return {
				refusal:
					"This project has a folder. Its runs work in their own copy of the project.",
			};
		}
		const repoPath = await ports.projects.clonePath(projectId, spaceId);
		if (repoPath === null) {
			return {
				refusal:
					"This device does not have this project. Add its folder there first.",
			};
		}
		if (runId === null) return { folder: null, branch: null };
		const { worktreePath, branch } = ports.worktreeOf(
			repoPath,
			runId.slice(0, 8),
		);
		return { folder: worktreePath, branch };
	}

	async function* serve(
		request: WorkRequest,
		via: Via,
		signal: AbortSignal,
	): AsyncGenerator<WorkReply> {
		try {
			const admitted = await admit(request, via);
			if ("refusal" in admitted) {
				yield { kind: "error", message: admitted.refusal };
				return;
			}
			const { call } = request;
			if (
				admitted.offers === null ||
				call.kind !== "session" ||
				!("offered" in call.input)
			) {
				const refusal =
					call.kind === "session" && !("offered" in call.input)
						? sessionRefusal(call.input, call.input.harness)
						: null;
				if (refusal !== null) {
					yield { kind: "error", message: refusal };
					return;
				}
				yield* ports.serve(
					device,
					{ ...request, call: declaredCall(call) },
					signal,
				);
				return;
			}
			const { profile } = call.input.offered;
			const offer = offerFor(admitted.offers, profile);
			const found = offer ? (ports.profileFor?.(offer.profile) ?? null) : null;
			const settings = found && isAgentProfile(found) ? found : null;
			if (!offer || !settings) {
				yield {
					kind: "error",
					message: `${device.name} no longer has the profile "${profile}".`,
				};
				return;
			}
			const refusal = sessionRefusal(call.input, settings.harness);
			if (refusal !== null) {
				yield { kind: "error", message: refusal };
				return;
			}
			const key = offerKey(request.spaceId, offer.profile);
			const stop = new AbortController();
			const both = AbortSignal.any([signal, stop.signal]);
			const forget = calls.add(request.spaceId, offer.profile, () =>
				stop.abort(),
			);
			const withdrawn = () => stop.signal.aborted && !signal.aborted;
			let release: (() => void) | null = null;
			try {
				release = await slots.take(key, offer.sessionCap, both);
				for await (const reply of ports.serve(
					device,
					{
						...request,
						call: {
							kind: "session",
							input: offeredSession(call.input, settings, offer.permissionCap),
						},
					},
					both,
				)) {
					if (withdrawn()) break;
					yield reply;
				}
			} catch (error) {
				if (!withdrawn()) throw error;
			} finally {
				release?.();
				forget();
			}
			if (withdrawn()) {
				yield {
					kind: "error",
					message: `${device.name} no longer offers "${profile}" to this Space. Choose another device for this step.`,
				};
			}
		} catch (error) {
			if (!(error instanceof Refusal)) {
				console.error(
					`[offers] a ${request.call.kind} call for ${request.spaceId} failed:`,
					error,
				);
			}
			yield { kind: "error", message: wordsFor(error) };
		}
	}

	const walkedHere: WorkRelay = {
		call: (_deviceId, request, signal) =>
			serve(request, WALKED_HERE, signal ?? new AbortController().signal),
		online: () => true,
	};
	const local = ports.sessions?.relay(walkedHere) ?? walkedHere;

	return {
		serve,
		inForce: offersHere,
		withdrawn: (spaceId, profile) => calls.withdrawn(spaceId, profile),

		deviceFor(run) {
			const { personId } = run.plan;
			const admitted = ports.remote(local, device, {
				spaceId: run.spaceId,
				projectId: run.projectId,
				personId: personId ?? "",
				runId: run.id,
			});
			const pick = async (): Promise<Device> =>
				personId !== null && personId === (await ownerHere(run.spaceId))
					? device
					: admitted;
			return {
				id: device.id,
				name: device.name,
				state: async () => (await pick()).state(),
				capabilities: async (query) => (await pick()).capabilities(query),
				async *session(input) {
					yield* (await pick()).session(input);
				},
				async *exec(input) {
					yield* (await pick()).exec(input);
				},
				callTool: async (input) => (await pick()).callTool(input),
				request: async (input) => (await pick()).request(input),
				readFile: async (input) => (await pick()).readFile(input),
				decide: (async (input: Parameters<Device["decide"]>[0]) =>
					(await pick()).decide(input as never)) as Device["decide"],
				worktree: async (run) => (await pick()).worktree(run),
				restoreWorktree: async (input) => (await pick()).restoreWorktree(input),
				...(device.runFolder
					? {
							runFolder: async (run: RunRef) =>
								runFoldersOf(await pick()).runFolder(run),
						}
					: {}),
				handOff: async (input) => (await pick()).handOff(input),
				receiveHandOff: async (input) => (await pick()).receiveHandOff(input),
				itemBranch: async (input) => (await pick()).itemBranch(input),
				...(device.snapshotWorktree && device.worktreeChanges
					? {
							snapshotWorktree: async (input: SnapshotInput) =>
								snapshotsOf(await pick()).snapshotWorktree(input),
							worktreeChanges: async (input: ChangesInput) =>
								snapshotsOf(await pick()).worktreeChanges(input),
						}
					: {}),
			};
		},
	};
}
