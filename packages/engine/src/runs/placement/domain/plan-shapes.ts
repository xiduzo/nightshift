import type {
	DecisionNode,
	Flow,
	FlowNode,
	FlowSources,
	ModelAddress,
	ProfileSettings,
	permissionModeSchema,
	ValueNode,
} from "@nightshift/flows";
import type { z } from "zod";
import type { DeviceProfile, RunPlan, StartRunInput } from "../../../contract";

export type PlacedOn<D> = {
	device: D;
	id: string;
	name: string;
	thisDevice: boolean;
	hasClone: boolean;
	offered?: OfferedPlacement;
	offline?: boolean;
};

export type OfferedPlacement = {
	deviceName: string;
	offers: readonly {
		profile: string;
		profileName: string;
		permissionCap: z.infer<typeof permissionModeSchema>;
	}[];
	mayUse: boolean;
};

export type PlanLookups<D> = {
	walker: PlacedOn<D>;
	byId(id: string): Promise<PlacedOn<D> | null>;
	nodeDevice(id: string): Promise<PlacedOn<D> | null>;
	profileFor(id: string): ProfileSettings | null;
	lastKnown?(
		deviceId: string,
	): Promise<ReadonlyMap<
		string,
		{ name: string; settings: ProfileSettings }
	> | null>;
	deviceName?(deviceId: string): Promise<string | null>;
	flows(projectId: string): Promise<FlowSources>;
	keeperId?: string;
	hostId?: string;
	lastResort?(): Promise<readonly string[]>;
	profilesOf?(deviceId: string): Promise<readonly DeviceProfile[] | null>;
};

export type PlanOf<D> = {
	plan: RunPlan;
	notes: readonly string[];
	run: PlacedOn<D>;
	flow: Flow;
	flowName: string | null;
	flowRevision: string | null;
	calledFlows: Record<string, Flow>;
	calledFlowRevisions: Record<string, string>;
	groups: { at: PlacedOn<D>; nodes: FlowNode[] }[];
};

export type AddressCheck = {
	decider: NonNullable<DecisionNode["decider"] | ValueNode["decider"]>;
	address: ModelAddress;
};

export type RunFlows = {
	flow: Flow;
	flowName: string | null;
	flowRevision: string | null;
	calledFlows: Record<string, Flow>;
	calledFlowRevisions: Record<string, string>;
};

export type PlanRules<D, C> = {
	capabilitiesFor(nodes: readonly FlowNode[], device: D): Promise<C>;
	unfit(
		at: PlacedOn<D>,
		nodes: readonly FlowNode[],
		has: () => Promise<C | null>,
	): Promise<string | null>;
	works(node: FlowNode): "worktree" | "device" | null;
	profilesOn(
		device: D,
		ids: string[],
	): Promise<Record<string, ProfileSettings>>;
	addressesOn(
		device: D,
		checks: AddressCheck[],
	): Promise<Record<string, string | null> | undefined>;
	addressKey(check: AddressCheck): string;
	flowsForRun(sources: FlowSources, start: StartRunInput): RunFlows;
	takenOverSecrets(at: { host: boolean }): string;
};
