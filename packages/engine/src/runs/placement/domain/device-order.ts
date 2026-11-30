import {
	type Flow,
	type FlowNode,
	fallbacksOf,
	hasCascade,
	type ProfileRef,
	type ProfileSettings,
	profileOf,
	resolveNodeProfile,
	sameProfileRef,
	tierUsers,
	withTierNode,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import {
	type DeviceProfile,
	type FallbackDevice,
	fallbackKey,
	type NodeFields,
	type RunFallbacks,
	type StartRunInput,
} from "../../../contract";
import type { PlacedOn, PlanRules } from "./plan-shapes";

export type OrderDevices<D> = {
	walker: PlacedOn<D>;
	byId(id: string): Promise<PlacedOn<D> | null>;
	nodeDevice(id: string): Promise<PlacedOn<D> | null>;
	lastResort?(): Promise<readonly string[]>;
	keeperId?: string | undefined;
	hostId?: string | undefined;
	profilesOf?(deviceId: string): Promise<readonly DeviceProfile[] | null>;
	profileFor(id: string): ProfileSettings | null;
	lastKnown?(
		deviceId: string,
	): Promise<ReadonlyMap<
		string,
		{ name: string; settings: ProfileSettings }
	> | null>;
};

type Candidate = { id: string; pair: ProfileRef | null; node: FlowNode };

export type OrderRules<D, C> = Pick<
	PlanRules<D, C>,
	"capabilitiesFor" | "unfit" | "works" | "profilesOn" | "takenOverSecrets"
>;

export type ChosenDevices<D> = {
	flows: Flow[];
	run: PlacedOn<D>;
	fallbacks: RunFallbacks | null;
	notes: string[];
};

export const UNREACHABLE_DEVICE =
	"That device cannot take runs from this computer. Pair it with this computer, or choose another device.";

const unique = (ids: readonly (string | null | undefined)[]): string[] => [
	...new Set(ids.filter((id): id is string => !!id)),
];

function pinOf(node: FlowNode): string | undefined {
	const ref = profileOf(node);
	if (ref !== undefined) return ref.device;
	return "device" in node ? node.device : undefined;
}

function fieldsOf(node: FlowNode): NodeFields {
	const picked: NodeFields = {};
	for (const key of [
		"harness",
		"model",
		"permissionMode",
		"effort",
		"clis",
		"connections",
		"decider",
		"address",
	] as const) {
		const value = (node as Record<string, unknown>)[key];
		if (value !== undefined) (picked as Record<string, unknown>)[key] = value;
	}
	return picked;
}

function unplacedOf(flows: readonly Flow[]): FlowNode[] {
	return flows.flatMap((flow) =>
		flow.nodes.filter(
			(node) =>
				!hasCascade(node) &&
				profileOf(node) === undefined &&
				pinOf(node) === undefined,
		),
	);
}

export async function chooseDevices<D, C>(
	flows: readonly Flow[],
	start: Pick<StartRunInput, "deviceId" | "startedFrom">,
	byPerson: boolean,
	devices: OrderDevices<D>,
	rules: OrderRules<D, C>,
): Promise<ChosenDevices<D>> {
	const { walker } = devices;
	const [flow] = flows as [Flow, ...Flow[]];
	const pick = byPerson ? start.deviceId : undefined;
	const configured = flow.devices?.length
		? flow.devices
		: [devices.keeperId ?? walker.id];
	const starter = byPerson ? (start.startedFrom ?? walker.id) : undefined;

	const notes: string[] = [];
	const known = new Map<string, Promise<PlacedOn<D> | null>>();
	const refusals = new Map<string, Refusal>();
	const placed = (id: string, ask: "run" | "node" = "run") => {
		let at = known.get(id);
		if (!at) {
			at = (
				id === walker.id
					? Promise.resolve(walker)
					: ask === "run"
						? devices.byId(id)
						: devices.nodeDevice(id)
			).catch((error: unknown) => {
				if (!(error instanceof Refusal)) throw error;
				refusals.set(id, error);
				return null;
			});
			known.set(id, at);
		}
		return at;
	};
	const capabilities = new Map<string, Promise<C | null>>();
	function capabilitiesOf(at: PlacedOn<D>): Promise<C | null> {
		let has = capabilities.get(at.id);
		if (!has) {
			has = rules
				.capabilitiesFor(
					flows.flatMap((f) => f.nodes),
					at.device,
				)
				.catch((error: unknown) => {
					if (error instanceof Refusal) return null;
					throw error;
				});
			capabilities.set(at.id, has);
		}
		return has;
	}
	const whyUnfit = (at: PlacedOn<D>, nodes: readonly FlowNode[]) =>
		rules.unfit(at, nodes, () => capabilitiesOf(at));

	const runOrder = unique(
		!byPerson
			? [start.deviceId ?? walker.id]
			: [
					pick,
					...configured,
					starter,
					...((await devices.lastResort?.()) ?? []),
				],
	);
	const unplaced = unplacedOf(flows);
	let run: PlacedOn<D> | null = null;
	let firstPlaced: PlacedOn<D> | null = null;
	let firstPlacedId: string | null = null;
	let runId: string | null = null;
	const passedOver: string[] = [];
	for (const id of runOrder) {
		const at = await placed(id);
		if (!at) {
			const refusal = refusals.get(id);
			if (id === pick && refusal?.kind !== "unavailable") {
				throw refusal ?? new Refusal("invalid", UNREACHABLE_DEVICE);
			}
			continue;
		}
		firstPlaced ??= at;
		firstPlacedId ??= id;
		if (at.offered?.offers.length === 0 && id !== pick) continue;
		const why = await whyUnfit(at, unplaced);
		if (why === null) {
			run = at;
			runId = id;
			break;
		}
		passedOver.push(why);
	}
	if (!run) {
		if (!firstPlaced) {
			const first = runOrder.flatMap((id) => refusals.get(id) ?? [])[0];
			throw first ?? new Refusal("invalid", UNREACHABLE_DEVICE);
		}
		run = firstPlaced;
		runId = firstPlacedId;
	}
	const runTakenOver = runId !== runOrder[0];
	if (runTakenOver) {
		const why = passedOver.map((reason) => `${reason}. `).join("");
		notes.push(
			`${why}${run.name} takes over the run. ${rules.takenOverSecrets({ host: runId === devices.hostId })}`,
		);
	}

	const profilesOf = (id: string) =>
		devices.profilesOf?.(id) ?? Promise.resolve(null);

	async function settingsOf(
		at: PlacedOn<D>,
		id: string,
	): Promise<ProfileSettings | null> {
		if (at.thisDevice) return devices.profileFor(id);
		if (at.offline) {
			return (await devices.lastKnown?.(at.id))?.get(id)?.settings ?? null;
		}
		return (await rules.profilesOn(at.device, [id]))[id] ?? null;
	}

	async function profileName(ref: ProfileRef): Promise<string> {
		const listed = (await profilesOf(ref.device))?.find(
			(p) => p.id === ref.profile,
		)?.name;
		return (
			listed ??
			(await devices.lastKnown?.(ref.device))?.get(ref.profile)?.name ??
			ref.profile
		);
	}

	function candidatesOf(node: FlowNode, pin: string): Candidate[] {
		const ref = profileOf(node);
		if (ref === undefined) {
			return unique(
				!byPerson ? [pin, ...configured] : [pick, pin, ...configured, starter],
			).map((id) => ({
				id,
				pair: null,
				node: id === pin ? node : ({ ...node, device: id } as FlowNode),
			}));
		}
		const pairs = [ref, ...fallbacksOf(node)];
		return [
			...pairs.filter((pair) => pair.device === pick),
			...pairs.filter((pair) => pair.device !== pick),
		].map((pair) => ({
			id: pair.device,
			pair,
			node: sameProfileRef(pair, ref)
				? node
				: ({ ...node, profile: pair } as FlowNode),
		}));
	}

	async function unusableBackup(
		node: FlowNode,
		at: PlacedOn<D>,
		pair: ProfileRef,
	): Promise<string | null> {
		const own = profileOf(node);
		if (own !== undefined && sameProfileRef(pair, own)) return null;
		if (at.offered) {
			return at.offered.offers.some((offer) => offer.profile === pair.profile)
				? null
				: `${at.name} does not offer "${await profileName(pair)}"`;
		}
		const has = (await profilesOf(at.id))?.some((p) => p.id === pair.profile);
		return has
			? null
			: `${at.name} has no profile "${await profileName(pair)}"`;
	}

	const fallbacks: Record<string, FallbackDevice[]> = {};
	async function placeOne(node: FlowNode): Promise<FlowNode> {
		const pin = pinOf(node);
		if (pin === undefined) return node;
		const candidates = candidatesOf(node, pin);
		const unknownPin = !(await placed(pin, "node"));
		const options: { candidate: Candidate; at: PlacedOn<D> }[] = [];
		const reasons = new Map<Candidate, string>();
		for (const candidate of candidates) {
			const { id, pair } = candidate;
			const at = await placed(id, "node");
			if (!at) continue;
			if (pair) {
				const why = await unusableBackup(node, at, pair);
				if (why !== null) {
					reasons.set(candidate, why);
					continue;
				}
			} else if (at.offered && id !== pin && id !== pick) {
				continue;
			}
			options.push({ candidate, at });
		}
		let chosen: (typeof options)[number] | null = null;
		for (const option of options) {
			const why = await whyUnfit(option.at, [option.candidate.node]);
			if (why === null) {
				chosen = option;
				break;
			}
			reasons.set(option.candidate, why);
		}
		const result = chosen?.candidate.node ?? node;
		const resultId = pinOf(result);
		if (chosen !== null && chosen.candidate !== candidates[0]) {
			const why = [
				...(unknownPin ? ["The device it names is not in this Space"] : []),
				...candidates
					.slice(0, candidates.indexOf(chosen.candidate))
					.flatMap((candidate) => reasons.get(candidate) ?? []),
			]
				.map((reason) => `${reason}. `)
				.join("");
			const taker = chosen.candidate.pair
				? `${await profileName(chosen.candidate.pair)} on ${chosen.at.name}`
				: chosen.at.name;
			notes.push(
				`${why}${taker} takes over node "${node.id}". ${rules.takenOverSecrets({ host: chosen.at.id === devices.hostId })}`,
			);
		}
		const needsClone = rules.works(node) === "worktree";
		const rest: FallbackDevice[] = [];
		for (const { at, candidate } of options) {
			const { pair } = candidate;
			if (at.id === resultId || at.offered) continue;
			if (needsClone && !at.hasClone) continue;
			const fallback: FallbackDevice = { id: at.id, name: at.name };
			if (pair) {
				const settings = await settingsOf(at, pair.profile);
				if (!settings) continue;
				const resolved = resolveNodeProfile(
					candidate.node,
					settings,
					await profileName(pair),
				);
				if ("problem" in resolved) continue;
				fallback.profile = pair;
				fallback.fields = fieldsOf(resolved.node);
			}
			rest.push(fallback);
		}
		if (rest.length > 0) fallbacks[fallbackKey(result)] = rest;
		return result;
	}

	const moved: Flow[] = [];
	for (const body of flows) {
		const nodes: FlowNode[] = [];
		for (const node of body.nodes) {
			if (!hasCascade(node)) {
				nodes.push(await placeOne(node));
				continue;
			}
			let climbing: FlowNode = node;
			for (const tier of tierUsers(node)) {
				const next = await placeOne(tier.node);
				if (next !== tier.node) {
					climbing = withTierNode(climbing, tier.index, next);
				}
			}
			nodes.push(climbing);
		}
		moved.push({ ...body, nodes });
	}

	const holdsService = flows.some((f) =>
		f.nodes.some((node) => node.type === "service"),
	);
	const runRest: FallbackDevice[] = [];
	if (byPerson) {
		for (const id of runOrder) {
			const at = await placed(id);
			if (!at || at.id === run.id || at.offered || !at.hasClone) continue;
			runRest.push({ id: at.id, name: at.name });
		}
	}
	const any = runRest.length > 0 || Object.keys(fallbacks).length > 0;
	return {
		flows: moved,
		run,
		fallbacks:
			any && !holdsService
				? {
						run: runRest,
						nodes: fallbacks,
						...(devices.hostId ? { hostId: devices.hostId } : {}),
					}
				: null,
		notes,
	};
}
