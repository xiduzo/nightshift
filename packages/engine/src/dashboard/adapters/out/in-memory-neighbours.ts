import type { AnswerCost } from "../../../assistant";
import type { Actor } from "../../../contract";
import { energyOfRun } from "../../../energy";
import type { FlowRevisionItem } from "../../../flows";
import type { MoveFacts, RunDetail, RunSummary } from "../../../read";
import type {
	AnswerCosts,
	DashboardFlows,
	DashboardProjects,
	DashboardRuns,
	EnergyEstimates,
} from "../../application/ports";

const ONE_WH_PER_THOUSAND_OUTPUT = {
	large: 1,
	mid: 1,
	small: 1,
	input: 0,
	cached: 0,
};

export type Asked = { port: string; actor: Actor; request: unknown };

export function inMemoryDashboardPorts() {
	const asked: Asked[] = [];
	const runs = new Map<string, RunSummary[]>();
	const details = new Map<string, RunDetail>();
	const moveFacts = new Map<string, MoveFacts>();
	const flows = new Map<string, string[]>();
	const revisions = new Map<string, FlowRevisionItem[]>();
	const projects = new Map<string, { id: string; name: string }[]>();
	const costs = new Map<string, AnswerCost[]>();
	const refusals = new Map<string, Error>();

	function ask(port: string, actor: Actor, request: unknown): void {
		asked.push({ port, actor, request });
		const refusal = refusals.get(port);
		if (refusal) throw refusal;
	}

	const dashboardRuns: DashboardRuns = {
		async list(actor, request) {
			ask("runs.list", actor, request);
			const all = runs.get(request.spaceId) ?? [];
			return request.projectId === undefined
				? all
				: all.filter((run) => run.projectId === request.projectId);
		},
		async finishedBefore(actor, request) {
			ask("runs.finishedBefore", actor, request);
			const { before } = request;
			return (runs.get(request.spaceId) ?? [])
				.filter(
					(run) =>
						run.projectId === request.projectId &&
						run.status === "finished" &&
						(run.createdAt < before.createdAt ||
							(run.createdAt === before.createdAt && run.id < before.id)),
				)
				.sort(
					(a, b) =>
						b.createdAt - a.createdAt ||
						(a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
				)
				.slice(0, request.limit);
		},
		async get(actor, request) {
			ask("runs.get", actor, request);
			const detail = details.get(request.runId);
			if (!detail) throw new Error("No such run.");
			return detail;
		},
		async paths(actor, request) {
			ask("runs.paths", actor, request);
			return new Map(
				request.runIds.flatMap((runId) => {
					const detail = details.get(runId);
					if (!detail) return [];
					const path = {
						status: detail.status,
						endedAt: detail.endedAt,
						lastActivityAt: detail.lastActivityAt,
						costUsd: detail.costUsd,
						cleaner: detail.hour?.cleaner ?? null,
						metrics: detail.metrics,
						flowRevision: detail.flowRevision,
						endNodes: detail.flow.nodes
							.filter((node) => node.type === "end")
							.map((node) => node.id),
						traversals: detail.traversals,
						steps: detail.steps,
					};
					return [[runId, path]];
				}),
			);
		},
		async moveFacts(actor, request) {
			ask("runs.moveFacts", actor, request);
			return new Map(
				request.runIds.flatMap((runId) => {
					const facts = moveFacts.get(runId);
					return facts ? [[runId, facts]] : [];
				}),
			);
		},
	};
	const dashboardFlows: DashboardFlows = {
		async list(actor, request) {
			ask("flows.list", actor, request);
			return (flows.get(request.projectId) ?? []).map((name) => ({ name }));
		},
		async revisions(actor, request) {
			ask("flows.revisions", actor, request);
			return revisions.get(`${request.projectId}/${request.name}`) ?? [];
		},
	};
	const dashboardProjects: DashboardProjects = {
		async list(actor, request) {
			ask("projects.list", actor, request);
			return projects.get(request.spaceId) ?? [];
		},
	};
	const answerCosts: AnswerCosts = {
		async list(actor, request) {
			ask("answerCosts.list", actor, request);
			return (costs.get(request.spaceId) ?? []).filter(
				(cost) => request.since === undefined || cost.at >= request.since,
			);
		},
	};

	const energy: EnergyEstimates = {
		of: (metrics) => energyOfRun(metrics, ONE_WH_PER_THOUSAND_OUTPUT),
	};

	return {
		runs: dashboardRuns,
		flows: dashboardFlows,
		projects: dashboardProjects,
		answerCosts,
		energy,
		asked,
		setRuns(spaceId: string, list: readonly (RunSummary | RunDetail)[]) {
			runs.set(spaceId, [...list]);
			for (const run of list) {
				if ("steps" in run) details.set(run.id, run);
			}
		},
		setMoveFacts(runId: string, facts: MoveFacts) {
			moveFacts.set(runId, facts);
		},
		setFlows(projectId: string, names: readonly string[]) {
			flows.set(projectId, [...names]);
		},
		setRevisions(
			projectId: string,
			name: string,
			list: readonly FlowRevisionItem[],
		) {
			revisions.set(`${projectId}/${name}`, [...list]);
		},
		setProjects(
			spaceId: string,
			list: readonly { id: string; name: string }[],
		) {
			projects.set(spaceId, [...list]);
		},
		setAnswerCosts(spaceId: string, list: readonly AnswerCost[]) {
			costs.set(spaceId, [...list]);
		},
		refuse(port: string, error: Error) {
			refusals.set(port, error);
		},
	};
}

export const NO_METRICS: RunSummary["metrics"] = {
	wallMs: null,
	agentMs: 0,
	gateWaitMs: 0,
	tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	costBasis: "billed",
	prUrl: null,
};

let made = 0;

export function runSummaryOf(fields: Partial<RunSummary> = {}): RunSummary {
	made += 1;
	const walker = { id: "device-1", name: "this computer", thisDevice: true };
	return {
		id: `run-${made}`,
		projectId: "p1",
		walker,
		device: walker,
		trigger: { kind: "manual" },
		startedBy: null,
		flowName: "night",
		title: `Run ${made}`,
		worktreePath: "",
		branch: `nightshift/run-${made}`,
		baseRef: "main",
		status: "finished",
		reason: null,
		result: null,
		wakeAt: null,
		signal: null,
		inputs: {},
		stopAt: null,
		stopAfterStep: false,
		createdAt: 0,
		endedAt: null,
		costUsd: 0,
		costEstimated: false,
		costMissing: 0,
		costCalls: 1,
		warnings: [],
		subflows: [],
		gates: [],
		sleeps: [],
		neededYou: [],
		metrics: NO_METRICS,
		lastActivityAt: fields.createdAt ?? 0,
		endReason: "finished",
		...fields,
	};
}
