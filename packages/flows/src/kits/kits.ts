import { type Flow, type FlowInput, flowSchema } from "../flow";
import { calledFlowNames, kitNameSchema, type NodeFamily } from "../nodes";
import { emailSendKit } from "./email/send";
import { feedsReadKit } from "./feeds/read";
import { createBranchKit } from "./github/create-branch";
import { finishPrKit } from "./github/finish-pr";
import { publishDraftPrKit } from "./github/publish-draft-pr";
import { waitForChecksKit } from "./github/wait-for-checks";
import { watchPrKit } from "./github/watch-pr";
import { jiraAssignKit } from "./jira/assign";
import { jiraMoveKit } from "./jira/move";
import { KNOWLEDGE_SYNC_KITS, knowledgeReviewLearningsKit } from "./knowledge";
import { messageSendKit } from "./message/send";

export const KIT_PREFIX = "kit:";

type KitSource = {
	flow: FlowInput;
	family: NodeFamily;
	label: string;
	needsFolder?: boolean;
};

const SOURCES: Readonly<Record<string, KitSource>> = {
	"kit:github/create-branch": {
		flow: createBranchKit,
		family: "do",
		label: "Create a branch",
		needsFolder: true,
	},
	"kit:github/publish-draft-pr": {
		flow: publishDraftPrKit,
		family: "do",
		label: "Publish a draft pull request",
		needsFolder: true,
	},
	"kit:github/finish-pr": {
		flow: finishPrKit,
		family: "do",
		label: "Finish a pull request",
		needsFolder: true,
	},
	"kit:github/wait-for-checks": {
		flow: waitForChecksKit,
		family: "hold",
		label: "Wait for checks",
		needsFolder: true,
	},
	"kit:github/watch-pr": {
		flow: watchPrKit,
		family: "hold",
		label: "Watch a pull request",
		needsFolder: true,
	},
	"kit:jira/assign": {
		flow: jiraAssignKit,
		family: "do",
		label: "Assign a Jira work item",
	},
	"kit:jira/move": {
		flow: jiraMoveKit,
		family: "do",
		label: "Move a Jira work item",
	},
	"kit:message/send": {
		flow: messageSendKit,
		family: "do",
		label: "Send a message",
	},
	"kit:feeds/read": { flow: feedsReadKit, family: "do", label: "Read a feed" },
	"kit:email/send": {
		flow: emailSendKit,
		family: "do",
		label: "Send an email",
	},
	"kit:knowledge/review-learnings": {
		flow: knowledgeReviewLearningsKit,
		family: "decide",
		label: "Review learnings",
	},
	...Object.fromEntries(
		KNOWLEDGE_SYNC_KITS.map(({ kit, flow, kind }) => [
			kit,
			{
				flow,
				family: "do",
				label: `Knowledge: ${kind.label}`,
				needsFolder: kind.needsFolder,
			},
		]),
	),
};

export type Kit = {
	name: string;
	flow: Flow;
	family: NodeFamily;
	label: string;
	needsFolder: boolean;
};

let parsed: ReadonlyMap<string, Kit> | undefined;

function kits(): ReadonlyMap<string, Kit> {
	parsed ??= new Map(
		Object.entries(SOURCES).map(
			([name, { flow, family, label, needsFolder }]) => [
				name,
				{
					name,
					flow: flowSchema.parse(flow),
					family,
					label,
					needsFolder: needsFolder ?? false,
				},
			],
		),
	);
	return parsed;
}

export function isKitName(name: string): boolean {
	return name.startsWith(KIT_PREFIX);
}

export function kitFlow(name: string): Flow | undefined {
	return kits().get(name)?.flow;
}

export function folderKit(name: string): Kit | undefined {
	const kit = kits().get(name);
	return kit?.needsFolder ? kit : undefined;
}

export function kitList(): Kit[] {
	return [...kits().values()].sort((a, b) =>
		a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
	);
}

export function kitCopyName(name: string): string | null {
	if (!kitNameSchema.safeParse(name).success) return null;
	return name.slice(KIT_PREFIX.length).replace("/", "-");
}

const KNOWLEDGE_KITS = `${KIT_PREFIX}knowledge/`;

export const REVIEW_LEARNINGS_KIT = `${KNOWLEDGE_KITS}review-learnings`;

export function isKnowledgeKit(name: string): boolean {
	return name.startsWith(KNOWLEDGE_KITS);
}

export function knowledgeKitsOf(flow: Flow): string[] {
	const names = new Set<string>();
	for (const node of flow.nodes) {
		if (node.type !== "call") continue;
		for (const name of calledFlowNames(node)) {
			if (isKnowledgeKit(name)) names.add(name);
		}
	}
	return [...names].sort();
}
