import { randomUUID } from "node:crypto";
import {
	type FlowDocuments,
	HostUnreachableError,
	START_DEADLINE_MS,
	type WalkFile,
} from "@nightshift/engine";
import { Refusal } from "@nightshift/refusal";
import { now } from "@nightshift/time";
import {
	addedProjectSchema,
	type HostClient,
	type HostRelay,
	hostAnswer,
	type InStep,
} from "../contract";
import type { PendingOnHosts, RunCommands } from "../exchange";
import type { DeviceLinks, HostSpaces } from "../links";
import { createSpaceRoutes } from "./route";

export function createRelay(deps: {
	engine(): {
		hostSpaces: Pick<HostSpaces, "hostOf">;
		exchange: {
			commands: Pick<RunCommands, "enqueue">;
			pendingOnHosts: Pick<PendingOnHosts, "add">;
		};
	};
	registry(): {
		get(deviceId: string): Promise<{ revokedAt: number | null } | null>;
	};
	links(): Pick<DeviceLinks, "get">;
	flows: Pick<FlowDocuments, "withHistory">;
	flowSyncMs?: number;
}): HostRelay {
	const { route, onHost } = createSpaceRoutes({
		hostOf: (spaceId) => deps.engine().hostSpaces.hostOf(spaceId),
		links: deps.links,
	});

	async function inStep(
		spaceId: string,
		names: readonly string[],
		options?: { timeoutMs?: number; signal?: AbortSignal },
	): Promise<InStep> {
		const to = await route(spaceId);
		if (to.at === "here") return "in step";
		const link = to.at === "host" ? deps.links().get(to.hostId) : undefined;
		if (!link) return "unreachable";
		return (await link.inStep(names, options)) ? "in step" : "timed out";
	}

	async function leaseCall<T>(
		spaceId: string,
		use: (client: HostClient) => Promise<T>,
	): Promise<T> {
		try {
			return await onHost(spaceId, use, {
				late: () => new HostUnreachableError(),
			});
		} catch (error) {
			if (error instanceof Refusal) throw error;
			throw new HostUnreachableError();
		}
	}

	return {
		async command(command) {
			const to = await route(command.spaceId);
			if (to.at === "unreachable") throw to.because;
			if (to.at === "host") {
				await to.ask((client) => client.sync.command(command));
				if (command.walkerId === to.hostId) return;
				deps.engine().exchange.pendingOnHosts.add(to.hostId, {
					id: `sent-${randomUUID()}`,
					spaceId: command.spaceId,
					runId: command.runId,
					kind: command.kind,
					createdAt: now(),
				});
				return;
			}
			const walker = await deps.registry().get(command.walkerId);
			if (!walker || walker.revokedAt) {
				throw new Refusal(
					"conflict",
					"The device that runs this run has no access to this computer.",
				);
			}
			await deps.engine().exchange.commands.enqueue(command);
		},

		async addProject({ spaceId, name, remote }) {
			return hostAnswer(
				addedProjectSchema,
				await onHost(spaceId, (client) =>
					client.sync.addProject({ spaceId, name, remote }),
				),
			);
		},

		async addWithoutFolder({ spaceId, name }) {
			return hostAnswer(
				addedProjectSchema,
				await onHost(spaceId, (client) =>
					client.sync.addWithoutFolder({ spaceId, name }),
				),
			);
		},

		async addClone({ spaceId, projectId, deviceName }) {
			await onHost(spaceId, (client) =>
				client.sync.addClone({ spaceId, projectId, deviceName }),
			);
		},

		async offer(input) {
			await onHost(input.spaceId, (client) => client.sync.offer(input));
		},

		async withdrawOffer(input) {
			await onHost(input.spaceId, (client) => client.sync.withdrawOffer(input));
		},

		async archiveGet(ref) {
			const to = await route(ref.spaceId);
			if (to.at === "unreachable") throw to.because;
			if (to.at === "here") return null;
			if (ref.kind !== "content") {
				return to.ask((client) => client.archive.get({ ref }));
			}
			const { spaceId, sha256 } = ref;
			const content = await to.ask((client) =>
				client.archive.knowledgeGet({ spaceId, sha256 }),
			);
			return content === null
				? null
				: new Uint8Array(Buffer.from(content, "base64"));
		},

		async archivePut(entry) {
			const to = await route(entry.ref.spaceId);
			if (to.at === "unreachable") throw to.because;
			if (to.at === "here") return false;
			if (entry.ref.kind === "content") {
				const { spaceId, sha256 } = entry.ref;
				const content = Buffer.from(entry.content as Uint8Array).toString(
					"base64",
				);
				await to.ask((client) =>
					client.archive.knowledgePut({ spaceId, sha256, content }),
				);
			} else {
				const { ref, content, stamp } = entry as WalkFile;
				await to.ask((client) =>
					client.archive.put({ ref, content, ...(stamp ? { stamp } : {}) }),
				);
			}
			return true;
		},

		async *follow(step, afterSeq, signal) {
			yield* await onHost(step.spaceId, (client) =>
				client.archive.follow({ step, afterSeq }, { signal }),
			);
		},

		inStep,

		async heldStarts(input) {
			const to = await route(input.spaceId);
			if (to.at === "here") return [];
			if (to.at === "unreachable") throw to.because;
			return to.ask((client) => client.sync.heldStarts(input));
		},

		async startHeldNow(input) {
			return onHost(input.spaceId, (client) => client.sync.startHeldNow(input));
		},

		async cancelHeld(input) {
			await onHost(input.spaceId, (client) => client.sync.cancelHeld(input));
		},

		async reachable(spaceId) {
			return (await route(spaceId)).at === "host";
		},

		async startRun(input) {
			const { startedBy: _person, ...start } = input;
			const to = await route(input.spaceId);
			if (to.at === "unreachable") throw to.because;
			if (to.at === "here") throw new HostUnreachableError();
			if ("flowName" in input) {
				const flows = await deps.flows.withHistory(
					input.projectId,
					({ current, history }) =>
						inStep(input.spaceId, [current.name, history.name], {
							...(deps.flowSyncMs ? { timeoutMs: deps.flowSyncMs } : {}),
						}),
				);
				if (flows === "unreachable") throw new HostUnreachableError();
				if (flows === "timed out") {
					throw new Refusal(
						"unavailable",
						"The flows of this project are not on the computer that keeps this Space yet. Start the run again in a moment.",
					);
				}
			}
			return to.ask(
				(client, signal) =>
					start.test === undefined
						? client.sync.startRun(start, { signal })
						: client.sync.startTest({ ...start, test: start.test }, { signal }),
				{
					deadlineMs: START_DEADLINE_MS + 30_000,
					late: () =>
						new Refusal(
							"unavailable",
							"The computer that keeps this Space did not answer in time. Check the run list, then start the run again.",
						),
				},
			);
		},

		leases: {
			async take({ walkerId: _walker, ...take }) {
				return leaseCall(take.spaceId, (client) => client.leases.take(take));
			},
			async renew({ spaceId, runId, names }) {
				return leaseCall(spaceId, (client) =>
					client.leases.renew({ spaceId, runId, names: [...names] }),
				);
			},
			async release({ spaceId, runId, names }) {
				await leaseCall(spaceId, (client) =>
					client.leases.release({
						spaceId,
						runId,
						...(names ? { names: [...names] } : {}),
					}),
				);
			},
		},

		async devices(input) {
			const to = await route(input.spaceId);
			if (to.at === "unreachable") throw to.because;
			return to.at === "host"
				? to.ask((client) => client.sync.devices(input))
				: [];
		},
	};
}
