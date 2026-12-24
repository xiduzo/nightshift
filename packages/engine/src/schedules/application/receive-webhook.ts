import {
	type FlowInputDef,
	type JsonValue,
	loadFlowSource,
	type Schedule,
	type WebhookEvent,
	webhookEvent,
	webhookHolds,
	webhookInputs,
	webhookSecretName,
	webhookSignalKey,
} from "@nightshift/flows";
import { Refusal, wordsFor } from "@nightshift/refusal";
import { scheduledStart } from "../domain/scheduled-start";
import {
	recordedKey,
	WEBHOOK_ERROR_WORDS,
	WEBHOOK_SECRET_WORDS,
	type WebhookAnswer,
	type WebhookRefusals,
	type WebhookSignal,
	webhookRefusal,
	webhookScheduleOf,
} from "../domain/webhook-delivery";
import { webhookAuthentic } from "../domain/webhook-proof";
import type {
	Clock,
	PullRequestScorer,
	ScheduledProjects,
	ScheduledRuns,
	ScheduleLog,
	ScheduleStore,
	ScheduleSwitch,
	WebhookSecrets,
} from "./ports";

export type ReceiveWebhookPorts = {
	clock: Clock;
	store: Pick<ScheduleStore, "list" | "flows">;
	secrets: WebhookSecrets;
	switch: ScheduleSwitch;
	projects: Pick<ScheduledProjects, "firesHere">;
	runs: Pick<ScheduledRuns, "signal" | "start" | "hold">;
	scorer: PullRequestScorer;
	log: Pick<ScheduleLog, "received">;
	refusals: Pick<WebhookRefusals, "add">;
	noSecret: string;
};

export type WebhookRequest = {
	projectId: string;
	scheduleId: string;
	headers: Headers;
	body: Uint8Array;
};

export const receiveWebhook =
	(ports: ReceiveWebhookPorts) =>
	async (
		request: WebhookRequest,
	): Promise<{ answer: WebhookAnswer; done: Promise<void> }> => {
		const { clock, store, secrets, projects, runs, scorer, log, refusals } =
			ports;

		async function find(
			projectId: string,
			scheduleId: string,
		): Promise<Schedule | null> {
			try {
				const { schedules } = await store.list(projectId, { validate: false });
				return webhookScheduleOf(schedules, scheduleId);
			} catch {
				return null;
			}
		}

		async function flowInputs(
			projectId: string,
			flow: string,
		): Promise<readonly FlowInputDef[]> {
			try {
				const sources = await store.flows(projectId);
				return loadFlowSource(sources, flow).flow?.inputs ?? [];
			} catch {
				return [];
			}
		}

		async function act(
			projectId: string,
			schedule: Schedule,
			at: number,
			webhook: WebhookEvent,
		): Promise<void> {
			let runId: string | null = null;
			let woke = 0;
			let signal: WebhookSignal | null = null;
			const errors: string[] = [];
			if (schedule.signal) {
				const key = await webhookSignalKey(schedule, webhook);
				if ("error" in key) {
					errors.push(WEBHOOK_ERROR_WORDS.signalKey(key.error));
				} else {
					try {
						const { name } = schedule.signal;
						const wakes = await runs.signal(projectId, {
							name,
							key: key.key,
							data: webhook as unknown as JsonValue,
						});
						const { woke: woken, ...missed } = wakes;
						woke = woken;
						signal = { name, key: recordedKey(key.key), ...missed };
					} catch (cause) {
						console.error(
							`[webhooks] ${schedule.id} could not send its signal`,
							cause,
						);
						errors.push(wordsFor(cause));
					}
				}
			}
			if (schedule.scorePullRequests === true) {
				try {
					await scorer.take(projectId, webhook);
				} catch (cause) {
					console.error(
						`[webhooks] ${schedule.id} could not score pull requests`,
						cause,
					);
					errors.push(wordsFor(cause));
				}
			}
			if (schedule.flow !== undefined) {
				try {
					const inputs = webhookInputs(
						schedule,
						await flowInputs(projectId, schedule.flow),
						webhook,
					);
					const input = scheduledStart(projectId, schedule, schedule.flow, at, {
						inputs,
					});
					const trigger = {
						kind: "webhook",
						scheduleId: schedule.id,
						at,
					} as const;
					const wait = schedule.cleanerWaitMinutes;
					if (wait !== undefined) {
						const started = await runs.hold(input, trigger, wait);
						runId = "runId" in started ? started.runId : null;
					} else {
						runId = (await runs.start(input, trigger)).id;
					}
				} catch (cause) {
					if (!(cause instanceof Refusal)) {
						console.error(
							`[webhooks] ${schedule.id} did not start a run`,
							cause,
						);
					}
					errors.push(wordsFor(cause));
				}
			}
			await log.received({
				projectId,
				scheduleId: schedule.id,
				at,
				result: "accepted",
				runId,
				woke,
				signal,
				error: errors.length > 0 ? errors.join(" ") : null,
			});
		}

		const at = clock();
		const { projectId, scheduleId, headers, body } = request;
		const done = Promise.resolve();
		const schedule = await find(projectId, scheduleId);
		const secretName = schedule
			? webhookSecretName(schedule.webhook?.secret ?? "")
			: null;
		const secret = secretName
			? await secrets.value(secretName, projectId)
			: undefined;
		const authentic = webhookAuthentic(headers, body, secret ?? ports.noSecret);
		if (!schedule) return { answer: { kind: "not-found" }, done };
		if (secret === undefined || secret === "") {
			refusals.add(
				projectId,
				scheduleId,
				at,
				WEBHOOK_SECRET_WORDS.noValue(secretName),
			);
			return { answer: { kind: "not-found" }, done };
		}
		if (!authentic) {
			refusals.add(
				projectId,
				scheduleId,
				at,
				headers.has("x-hub-signature-256") || headers.has("authorization")
					? WEBHOOK_SECRET_WORDS.wrong
					: WEBHOOK_SECRET_WORDS.none,
			);
			return { answer: { kind: "not-found" }, done };
		}

		const refusal = await webhookRefusal(
			schedule,
			() => ports.switch.started() && ports.switch.on(),
			() => projects.firesHere(projectId),
		);
		if (refusal !== null) {
			refusals.add(projectId, scheduleId, at, refusal);
			return { answer: { kind: "refused", reason: refusal }, done };
		}

		const webhook = webhookEvent(
			headers.entries(),
			new TextDecoder().decode(body),
		);
		const holds = await webhookHolds(schedule, webhook);
		if ("error" in holds || !holds.holds) {
			const filtered = log.received({
				projectId,
				scheduleId,
				at,
				result: "filtered",
				runId: null,
				woke: 0,
				signal: null,
				error: "error" in holds ? WEBHOOK_ERROR_WORDS.rule(holds.error) : null,
			});
			return { answer: { kind: "filtered" }, done: filtered };
		}
		return {
			answer: { kind: "accepted" },
			done: act(projectId, schedule, at, webhook),
		};
	};
