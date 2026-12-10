import {
	ATTR,
	ERROR_TYPE,
	OPERATION,
	PROVIDER,
	REGISTRY,
	SPAN,
	TOKEN_MODALITY,
} from "@nightshift/semconv";
import type {
	InstrumentName,
	RecordAttributes,
	RunRecord,
	SpanKey,
} from "./run-record";
import type {
	RecordedFact,
	TracedRun,
	TracedRunEnd,
	TracedStep,
	TracedStepEnd,
} from "./traced-run";

type Step = TracedStep;
type StepEnd = TracedStepEnd;
type Landing = NonNullable<StepEnd["landing"]>;

const OWN_SCORES: ReadonlySet<string> = new Set(
	REGISTRY.attributes[ATTR.score].members.filter((name) => name !== "_OTHER"),
);

const ERROR_CLASSES = new Set<string>(Object.values(ERROR_TYPE));

function errorTypeOf(message: string | null | undefined): string {
	if (message && ERROR_CLASSES.has(message)) return message;
	return ERROR_TYPE.other;
}

function providerOf(harness: string | undefined): string {
	switch (harness) {
		case "claude-code":
			return PROVIDER.claudeCode;
		case "codex":
			return PROVIDER.codex;
		case "grok-build":
			return PROVIDER.grokBuild;
		case "gemini":
			return PROVIDER.gemini;
		default:
			return PROVIDER.other;
	}
}

function workflowName(run: TracedRun): string {
	return run.flowName ?? "quick run";
}

function runAttributes(run: TracedRun): RecordAttributes {
	return {
		[ATTR.runId]: run.runId,
		[ATTR.conversationId]: run.runId,
		...(run.projectId ? { [ATTR.projectId]: run.projectId } : {}),
		...(run.flowName ? { [ATTR.flowId]: run.flowName } : {}),
	};
}

function runMetricAttributes(run: TracedRun): RecordAttributes {
	return {
		...(run.projectId ? { [ATTR.projectId]: run.projectId } : {}),
		[ATTR.flowId]: run.flowName ?? "quick-run",
	};
}

function landingAttributes(landing: Landing): RecordAttributes {
	return {
		[ATTR.ladderKind]: landing.ladder,
		[ATTR.ladderRung]: landing.rung,
		...(landing.tier !== null ? { [ATTR.ladderTier]: landing.tier } : {}),
		...(landing.ladder === "choice"
			? { [ATTR.ladderUnsure]: landing.unsure === true }
			: {}),
	};
}

function stepName(step: Step): { name: string; agent: boolean } {
	if (step.nodeType === "agent") {
		return { name: `${OPERATION.agent} ${step.nodeId}`, agent: true };
	}
	return { name: `${SPAN.step} ${step.nodeId}`, agent: false };
}

function point(
	records: RunRecord[],
	instrument: InstrumentName,
	value: number,
	attributes: RecordAttributes,
): void {
	records.push({ kind: "point", instrument, value, attributes });
}

function stepEnded(
	records: RunRecord[],
	run: TracedRun,
	step: Step,
	end: StepEnd,
): void {
	const { sessions } = end;
	const last = sessions.at(-1);
	const device = step.deviceId;
	const { name, agent } = stepName(step);
	const provider = providerOf(last?.harness);
	const usage = sessions.reduce(
		(total, session) => ({
			input: total.input + session.tokens.input,
			output: total.output + session.tokens.output,
			cacheRead: total.cacheRead + session.tokens.cacheRead,
			cacheWrite: total.cacheWrite + session.tokens.cacheWrite,
		}),
		{ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	);
	const who = last
		? {
				[ATTR.agent]: last.harness,
				...(last.model ? { [ATTR.model]: last.model } : {}),
			}
		: {};
	const spanKey: SpanKey = end.first
		? { of: "step", stepId: step.id }
		: { of: "later", id: step.id, seq: end.seq };
	const failed = end.error ? { [ATTR.errorType]: errorTypeOf(end.error) } : {};
	records.push({
		kind: "span",
		name,
		runId: run.runId,
		span: spanKey,
		parent: step.parentStepId
			? { of: "step", stepId: step.parentStepId }
			: { of: "run", runId: run.runId },
		from: end.openedAt,
		to: end.at,
		attributes: {
			...runAttributes(run),
			[ATTR.stepId]: step.id,
			[ATTR.nodeId]: step.nodeId,
			[ATTR.nodeKind]: step.nodeType,
			[ATTR.visit]: step.visit,
			[ATTR.outcome]: end.outcome,
			[ATTR.deviceId]: device,
			...(agent
				? {
						[ATTR.operation]: OPERATION.agent,
						[ATTR.provider]: provider,
						[ATTR.agentName]: step.nodeId,
						...(usage.input > 0 ? { [ATTR.usageInput]: usage.input } : {}),
						...(usage.output > 0 ? { [ATTR.usageOutput]: usage.output } : {}),
						...(usage.cacheRead > 0
							? { [ATTR.usageCacheRead]: usage.cacheRead }
							: {}),
						...(usage.cacheWrite > 0
							? { [ATTR.usageCacheWrite]: usage.cacheWrite }
							: {}),
					}
				: {}),
			...who,
			...(end.knowledge.searches > 0
				? { [ATTR.knowledgeSearches]: end.knowledge.searches }
				: {}),
			...(end.knowledge.reads > 0
				? { [ATTR.knowledgeReads]: end.knowledge.reads }
				: {}),
			...(end.knowledge.byFile > 0
				? { [ATTR.knowledgeFileUses]: end.knowledge.byFile }
				: {}),
			...failed,
		},
		error: end.error,
	});

	const labels = {
		...runMetricAttributes(run),
		[ATTR.nodeKind]: step.nodeType,
		[ATTR.deviceId]: device,
	};
	for (const wait of end.gateWaits) {
		const ms = Math.max(wait.to - wait.from, 0);
		records.push({
			kind: "span",
			name: `${SPAN.gate} ${step.nodeId}`,
			runId: run.runId,
			span: { of: "inner", stepId: step.id, what: "gate", from: wait.from },
			parent: spanKey,
			from: wait.from,
			to: wait.to,
			attributes: {
				...runAttributes(run),
				[ATTR.stepId]: step.id,
				[ATTR.nodeId]: step.nodeId,
				[ATTR.nodeKind]: step.nodeType,
				[ATTR.gateWaitMs]: ms,
			},
		});
		point(records, "gateWait", ms / 1000, labels);
	}
	for (const sleep of end.sleeps) {
		records.push({
			kind: "span",
			name: `${SPAN.wait} ${sleep.reason}`,
			runId: run.runId,
			span: { of: "inner", stepId: step.id, what: "wait", from: sleep.from },
			parent: spanKey,
			from: sleep.from,
			to: sleep.to,
			attributes: {
				...runAttributes(run),
				[ATTR.stepId]: step.id,
				[ATTR.nodeKind]: step.nodeType,
				[ATTR.waitReason]: sleep.reason,
			},
		});
	}

	const seconds = Math.max(end.at - end.openedAt, 0) / 1000;
	if (agent) {
		point(records, "agentDuration", seconds, {
			...labels,
			[ATTR.operation]: OPERATION.agent,
			[ATTR.provider]: provider,
			[ATTR.agentName]: step.nodeId,
			[ATTR.workflowName]: workflowName(run),
			...who,
			...failed,
		});
	} else {
		point(records, "stepDuration", seconds, {
			...labels,
			[ATTR.outcome]: end.outcome,
			...who,
			...failed,
		});
	}
	if (end.first && step.visit > 1) point(records, "retries", 1, labels);
	if (end.landing) {
		point(records, "ladderRung", 1, {
			...labels,
			...landingAttributes(end.landing),
		});
	}
	spent(records, run, step, end);
}

function spent(
	records: RunRecord[],
	run: TracedRun,
	step: Step,
	end: StepEnd,
): void {
	const labels = {
		...runMetricAttributes(run),
		[ATTR.nodeKind]: step.nodeType,
		[ATTR.deviceId]: step.deviceId,
	};
	const rung = step.rung ? { [ATTR.ladderRung]: step.rung } : {};
	if (end.costUsd !== null && end.costUsd > 0) {
		point(records, "cost", end.costUsd, {
			...labels,
			...rung,
			[ATTR.costBasis]: end.costBasis,
		});
	}
	for (const session of end.sessions) {
		const sessionProvider = providerOf(session.harness);
		const tokenLabels = {
			...labels,
			[ATTR.agent]: session.harness,
			...(session.model ? { [ATTR.model]: session.model } : {}),
			[ATTR.operation]: OPERATION.agent,
			[ATTR.provider]: sessionProvider,
			[ATTR.tokenModality]: TOKEN_MODALITY.unknown,
		};
		if (session.costUsd !== null && session.costUsd > 0) {
			point(records, "cost", session.costUsd, {
				...labels,
				...rung,
				[ATTR.agent]: session.harness,
				...(session.model ? { [ATTR.model]: session.model } : {}),
				[ATTR.costBasis]: session.costBasis,
			});
		}
		const { input, output, cacheRead, cacheWrite } = session.tokens;
		if (input > 0) point(records, "inputTokens", input, tokenLabels);
		if (output > 0) point(records, "outputTokens", output, tokenLabels);
		if (cacheRead > 0) {
			point(records, "cacheReadTokens", cacheRead, tokenLabels);
		}
		if (cacheWrite > 0) {
			point(records, "cacheWriteTokens", cacheWrite, tokenLabels);
		}
	}
}

function runEnded(
	records: RunRecord[],
	run: TracedRun,
	end: TracedRunEnd,
	deviceId: string,
): void {
	const from = end.first ? (run.startedAt ?? end.openedAt) : end.openedAt;
	const failed = end.status === "failed";
	records.push({
		kind: "span",
		name: `${OPERATION.workflow} ${workflowName(run)}`,
		runId: run.runId,
		span: end.first
			? { of: "run", runId: run.runId }
			: { of: "later", id: run.runId, seq: end.seq },
		parent: end.first ? null : { of: "run", runId: run.runId },
		from,
		to: end.at,
		attributes: {
			...runAttributes(run),
			[ATTR.operation]: OPERATION.workflow,
			[ATTR.workflowName]: workflowName(run),
			[ATTR.deviceId]: deviceId,
			[ATTR.trigger]: run.trigger,
			[ATTR.status]: end.status,
			...(end.reason ? { [ATTR.reason]: end.reason } : {}),
			...(end.first ? {} : { [ATTR.resumed]: true }),
			[ATTR.neededYou]: end.neededYou,
			...(failed ? { [ATTR.errorType]: errorTypeOf(end.endReason) } : {}),
		},
		error: failed ? (end.reason ?? "failed") : null,
	});
	const labels = { ...runMetricAttributes(run), [ATTR.deviceId]: deviceId };
	point(records, "workflowDuration", Math.max(end.at - from, 0) / 1000, {
		...labels,
		[ATTR.workflowName]: workflowName(run),
		[ATTR.operation]: OPERATION.workflow,
		[ATTR.status]: end.status,
		...(failed ? { [ATTR.errorType]: errorTypeOf(end.endReason) } : {}),
	});
	point(records, "runOutcome", 1, {
		...labels,
		[ATTR.status]: end.status,
		[ATTR.neededYou]: end.neededYou,
	});
}

function scored(
	records: RunRecord[],
	run: TracedRun,
	fact: Extract<RecordedFact, { kind: "scored" }>,
	deviceId: string,
): void {
	const labels = { ...runMetricAttributes(run), [ATTR.deviceId]: deviceId };
	if (!OWN_SCORES.has(fact.score)) {
		point(records, "flowMetric", fact.value, {
			...labels,
			[ATTR.flowMetricName]: fact.score,
		});
		return;
	}
	point(records, "score", fact.value, {
		...labels,
		[ATTR.score]: fact.score,
		...(fact.label ? { [ATTR.scoreLabel]: fact.label } : {}),
		...(fact.by ? { [ATTR.scoreBy]: fact.by } : {}),
	});
}

export function recordsOf(
	run: TracedRun,
	fact: RecordedFact,
	deviceId: string,
): RunRecord[] {
	const records: RunRecord[] = [];
	if (fact.kind === "step-ended") {
		const step = run.steps.find((s) => s.id === fact.stepId);
		const end = step?.ends.find((e) => e.seq === fact.seq);
		if (!step || !end) return records;
		if (run.test) spent(records, run, step, end);
		else stepEnded(records, run, step, end);
	} else if (run.test) {
		return records;
	} else if (fact.kind === "run-ended") {
		const end = run.ends.find((e) => e.seq === fact.seq);
		if (end) runEnded(records, run, end, deviceId);
	} else {
		scored(records, run, fact, deviceId);
	}
	return records;
}
