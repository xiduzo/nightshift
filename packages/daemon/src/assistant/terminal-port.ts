import {
	KNOWLEDGE_TERMINAL_INSTRUCTION,
	type TerminalPort,
} from "@nightshift/agents";
import type { AppRouterClient } from "@nightshift/api";
import { runReport } from "@nightshift/engine/run-status";
import { ORPCError } from "@orpc/server";
import { chatRun } from "./authoring";

const NOT_RUNNING =
	"Night Shift is not running on this computer. Start it, then try again.";

export const TERMINAL_INSTRUCTIONS = [
	"Night Shift's tools: build flows, and drive the runs of a night. A flow does the work of a project while nobody watches, so check a flow before you save it.",
	"Flows: Night Shift keeps the flows of a project as its own data, not as files. Read and save them only with these tools. Write flows as the nightshift-flows skill says. Look names up with list_profiles and list_tools: a node names a profile by the device and profile ids that list_profiles gives. To change a flow, start from get_flow and keep the positions and Sections of what you do not change, so the person sees a small change. Group a flow of more than about six nodes into Sections, one per phase. Check a flow with check_flow, then save it with save_flow.",
	"Runs: start a saved flow with start_run, and start a failed run again with its again field after you fix the flow. Follow runs with list_runs and get_run. Stop one with stop_run only when the person asks.",
	"Schedules: a flow that should start at set times needs a schedule: list_schedules, save_schedule and remove_schedule.",
	"Secrets: when check_flow or save_flow says a secret is not set, ask the person to save it in Night Shift. Never ask for its value: a value in this chat is no longer a secret.",
	"Gates: a Gate waits for a person. needs_me lists the Gates that wait, with how urgent each is, why it asks, what is done, the recommended option, the question and what each option does. The run continues at once on an answer, and an answer cannot be taken back: answer one with answer_gate only with the option the person chose.",
	`Knowledge: ${KNOWLEDGE_TERMINAL_INSTRUCTION}`,
].join("\n\n");

async function guard<T>(
	client: AppRouterClient,
	call: () => Promise<T>,
): Promise<T> {
	try {
		return await call();
	} catch (error) {
		if (error instanceof ORPCError) throw new Error(error.message);
		const up = await client.healthCheck().then(
			() => true,
			() => false,
		);
		if (!up) throw new Error(NOT_RUNNING);
		throw error;
	}
}

export function terminalPort(
	client: AppRouterClient,
	options: { ui: string },
): TerminalPort {
	const g = <T>(call: () => Promise<T>) => guard(client, call);
	type Harness = Parameters<
		AppRouterClient["harnesses"]["skills"]
	>[0]["harness"];
	return {
		projects: () =>
			g(async () =>
				(await client.projects.list()).map((p) => ({
					id: p.id,
					name: p.name,
					path: p.repoPath,
					...(!p.folder ? { folder: false as const } : {}),
				})),
			),
		flows: (projectId) => g(() => client.flows.map({ projectId })),
		profiles: (projectId) =>
			g(async () => {
				const [devices, mine] = await Promise.all([
					client.runs.devices({ projectId }),
					client.profiles.list(),
				]);
				const own = new Map(mine.map((p) => [p.id, p]));
				return devices.flatMap((device) =>
					(device.profiles ?? []).map((choice) => {
						const listed = {
							device: device.deviceId,
							profile: choice.id,
							name: choice.name,
							deviceName: device.name,
							kind: choice.kind,
						};
						const p = device.thisDevice ? own.get(choice.id) : undefined;
						if (!p) return listed;
						const description = p.description ?? null;
						if (!("harness" in p)) {
							return {
								...listed,
								decider: p.decider,
								...(p.model ? { model: p.model } : {}),
								...(p.address ? { address: p.address.baseUrl } : {}),
								description,
							};
						}
						return {
							...listed,
							harness: p.harness,
							model: p.model,
							description,
						};
					}),
				);
			}),
		tools: () =>
			g(async () => {
				const [clis, connections] = await Promise.all([
					client.cliTools.list(),
					client.connections.list(),
				]);
				return {
					clis: clis.map((t) => ({
						name: t.name,
						description: t.description,
						program: t.program,
						signsIn: t.login !== null,
					})),
					connections: connections.connections.map((c) => ({
						name: c.name,
						description: c.description,
					})),
				};
			}),
		skills: (projectId) =>
			g(async () => {
				const profiles = await client.profiles.list();
				const harnesses = [
					...new Set<Harness>(
						profiles.flatMap((p) =>
							"harness" in p ? [p.harness as Harness] : [],
						),
					),
				];
				const lists = await Promise.all(
					(harnesses.length > 0
						? harnesses
						: (["claude-code"] as Harness[])
					).map((harness) => client.harnesses.skills({ harness, projectId })),
				);
				const byName = new Map(
					lists.flat().map((skill) => [skill.name, skill] as const),
				);
				return [...byName.values()].sort(
					(a, b) =>
						Number(a.source !== "project") - Number(b.source !== "project"),
				);
			}),
		place: (projectId, name) =>
			g(async () => {
				const [flows, devices, clis, connections, projects] = await Promise.all(
					[
						client.flows.map({ projectId }),
						client.runs.devices({ projectId }),
						client.cliTools.list(),
						client.connections.list(),
						client.projects.list(),
					],
				);
				return {
					flows,
					name,
					devices,
					connections: connections.connections.map((c) => c.name),
					cliTools: clis.map((t) => ({
						name: t.name,
						program: t.program,
						signsIn: t.login !== null,
					})),
					folder: projects.find((p) => p.id === projectId)?.folder ?? true,
				};
			}),
		saveFlow: (projectId, name, flow) =>
			g(() => client.flows.save({ projectId, name, flow })),
		startRun: (projectId, flowName, inputs) =>
			g(async () => {
				const run = await client.runs.start({ projectId, flowName, inputs });
				return { id: run.id, status: run.status };
			}),
		runs: (projectId, { limit, statuses }) =>
			g(async () =>
				(await client.runs.list({ projectId, limit, statuses })).map((run) => ({
					id: run.id,
					flowName: run.flowName,
					title: run.title,
					status: run.status,
					reason: run.reason,
					createdAt: run.createdAt,
					endedAt: run.endedAt,
					cost: costOf(run),
					prUrl: run.metrics?.prUrl ?? null,
					...(run.test ? { test: run.test } : {}),
				})),
			),
		run: (projectId, runId) =>
			g(async () => {
				const detail = await client.runs.get({ runId }).catch(() => null);
				if (!detail || detail.projectId !== projectId) return null;
				const run = await chatRun(
					{
						stepTranscript: (id, stepId, signal) =>
							client.runs.stepTranscript({ runId: id, stepId }, { signal }),
					},
					detail,
					AbortSignal.timeout(15_000),
				);
				return {
					run,
					flowName: detail.flowName,
					cost: costOf(detail),
					prUrl: detail.metrics?.prUrl ?? null,
					report: runReport(detail),
				};
			}),
		startAgain: (runId) =>
			g(async () => {
				const run = await client.runs.startAgain({ runId });
				return { id: run.id, status: run.status };
			}),
		secretNames: (projectId) =>
			g(async () => {
				const [project, space, computer] = await Promise.all([
					client.projects.secrets({ projectId }),
					client.projects.spaceSecrets(),
					client.connections.list(),
				]);
				if (!project.available || !space.available) return null;
				return new Set([
					...project.secrets.map((secret) => secret.name),
					...space.secrets.map((secret) => secret.name),
					...computer.secrets.map((secret) => secret.name),
				]);
			}),
		schedules: (projectId) =>
			g(async () =>
				(await client.schedules.list({ projectId })).schedules.map(
					({ held: _held, deliveries: _deliveries, ...schedule }) => schedule,
				),
			),
		saveSchedules: (projectId, schedules) =>
			g(() => client.schedules.save({ projectId, schedules: [...schedules] })),
		nextTimes: (cron, timeZone) =>
			g(() =>
				client.schedules.preview({
					cron,
					count: 3,
					...(timeZone ? { timeZone } : {}),
				}),
			),
		stopRun: (runId, when) => g(() => client.runs.stop({ runId, when })),
		gates: () => g(() => client.gates.list()),
		answerGate: (answer) => g(() => client.gates.resolve(answer)),
		searchKnowledge: (projectId, query, limit) =>
			g(() =>
				client.knowledge.search({ projectId, query, limit, agent: true }),
			),
		knowledgeFiles: (projectId) =>
			g(() => client.knowledge.files({ projectId })),
		readKnowledge: (projectId, path, maxBytes, from) =>
			g(() =>
				client.knowledge.read({
					projectId,
					path,
					maxBytes,
					...(from ? { from } : {}),
					agent: true,
				}),
			),
		runLink: (runId, stepId) =>
			`${options.ui}/runs/${encodeURIComponent(runId)}${stepId ? `?step=${encodeURIComponent(stepId)}` : ""}`,
		flowLink: (projectId, name) =>
			`${options.ui}/projects/${encodeURIComponent(projectId)}/flows/${encodeURIComponent(name)}`,
	};
}

function costOf(run: {
	costUsd: number;
	costEstimated: boolean;
	costMissing: number;
	costCalls: number;
	metrics?: {
		costBasis: "billed" | "estimated" | "unknown";
		tokens: { input: number; output: number };
	};
}) {
	const tokens = run.metrics?.tokens;
	const used = tokens ? tokens.input + tokens.output : 0;
	return {
		usd: run.costUsd,
		estimated: run.costEstimated,
		missing: run.costMissing,
		calls: run.costCalls,
		basis: run.metrics?.costBasis ?? null,
		tokens:
			used > 0 && tokens
				? { input: tokens.input, output: tokens.output }
				: null,
	};
}
