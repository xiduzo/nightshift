import type { GateOption } from "../../../contract";
import {
	gatesWaitingTitle,
	type NoticeKind,
	type NoticeWords,
	titleOf,
} from "./words";

export type GateFacts = { lockScreen: boolean; options: GateOption[] };

export type NoticeMessage = {
	key: string;
	kind: NoticeKind | "gates-waiting";
	spaceId: string | null;
	runId: string | null;
	stepId: string | null;
	title: string;
	body?: string;
	alert: boolean;
	count: number | null;
	gate?: GateFacts;
	toldInApp?: boolean;
	at: number;
};

export type NoticeIds = {
	spaceId: string;
	runId: string;
	stepId: string | null;
};

export function noticeMessage(
	kind: NoticeKind,
	key: string,
	ids: NoticeIds,
	alert: boolean,
	at: number,
	words?: NoticeWords,
): NoticeMessage {
	return {
		key,
		kind,
		...ids,
		runId: ids.runId === "" ? null : ids.runId,
		title: words?.title ?? titleOf(kind),
		...(words?.body ? { body: words.body } : {}),
		alert,
		count: null,
		at,
	};
}

export function gateFactsOf(
	gate: { lockScreen?: boolean; choices?: string[] } | undefined,
	mayAnswer: boolean,
): GateFacts {
	if (!gate?.lockScreen || !mayAnswer)
		return { lockScreen: false, options: [] };
	return {
		lockScreen: true,
		options: (gate.choices ?? []).map((name) => ({ id: name, label: name })),
	};
}

export async function pushMessageOf(
	notice: {
		kind: NoticeKind;
		key: string;
		ids: NoticeIds;
		personId: string;
		words?: NoticeWords | undefined;
	},
	at: number,
	gate: (
		spaceId: string,
		key: string,
	) => { lockScreen?: boolean; choices?: string[] } | undefined,
	mayAnswer: (spaceId: string, personId: string) => Promise<boolean>,
): Promise<NoticeMessage> {
	const { kind, key, ids, personId, words } = notice;
	const msg = noticeMessage(kind, key, ids, true, at, words);
	if (kind !== "gate-opened") return msg;
	const ref = gate(ids.spaceId, key);
	return {
		...msg,
		gate: gateFactsOf(
			ref,
			ref?.lockScreen === true && (await mayAnswer(ids.spaceId, personId)),
		),
	};
}

export function claimOf(
	personId: string,
	key: string,
	kind: NoticeKind,
	ids: NoticeIds,
	words?: NoticeWords,
) {
	return {
		personId,
		key,
		kind,
		...ids,
		title: words?.title ?? null,
		body: words?.body ?? null,
	};
}

export function keptWords(row: {
	title: string | null;
	body: string | null;
}): NoticeWords | undefined {
	return row.title === null
		? undefined
		: { title: row.title, ...(row.body ? { body: row.body } : {}) };
}

export function keptNotice(row: {
	kind: NoticeKind;
	key: string;
	spaceId: string;
	runId: string;
	stepId: string | null;
	personId: string;
	title: string | null;
	body: string | null;
}): {
	kind: NoticeKind;
	key: string;
	ids: NoticeIds;
	personId: string;
	words: NoticeWords | undefined;
} {
	return {
		kind: row.kind,
		key: row.key,
		ids: { spaceId: row.spaceId, runId: row.runId, stepId: row.stepId },
		personId: row.personId,
		words: keptWords(row),
	};
}

export function gatesWaitingMessage(
	key: string,
	count: number,
	at: number,
): NoticeMessage {
	return {
		key,
		kind: "gates-waiting",
		spaceId: null,
		runId: null,
		stepId: null,
		title: gatesWaitingTitle(count),
		alert: true,
		count,
		at,
	};
}
