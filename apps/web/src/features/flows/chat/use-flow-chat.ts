import { now } from "@nightshift/client";
import type { AssistantAgent, Flow } from "@nightshift/flows";
import { useCallback, useEffect, useRef, useState } from "react";
import { client } from "@/shared/api";
import {
	applyChatEvent,
	type ChatThread,
	chatRequest,
	EMPTY_THREAD,
	endAnswer,
	type ProposalStatus,
	readThread,
	setProposalStatus,
	startAnswer,
	threadKey,
	threadOpening,
	writeThread,
} from "./chat-thread";
import { followChat, NO_ANSWER } from "./follow-chat";

const WRITE_EVERY_MS = 500;

function sessionStore(): Storage | undefined {
	try {
		return window.sessionStorage;
	} catch {
		return undefined;
	}
}

export function useFlowChat(projectId: string, flowName: string) {
	const key = threadKey(projectId, flowName);
	const [thread, setThread] = useState<ChatThread>(() =>
		readThread(sessionStore(), key),
	);
	const [streaming, setStreaming] = useState(false);
	const [activity, setActivity] = useState<string | null>(null);
	const running = useRef<AbortController | null>(null);
	const current = useRef(thread);
	current.current = thread;

	const written = useRef(0);
	useEffect(() => {
		const write = () => {
			written.current = now();
			writeThread(sessionStore(), key, thread);
		};
		const wait = streaming ? written.current + WRITE_EVERY_MS - now() : 0;
		if (wait <= 0) {
			write();
			return;
		}
		const timer = setTimeout(write, wait);
		return () => clearTimeout(timer);
	}, [key, thread, streaming]);
	useEffect(
		() => () => writeThread(sessionStore(), key, current.current),
		[key],
	);
	useEffect(() => () => running.current?.abort(), []);

	const post = useCallback(
		(
			text: string | null,
			flow: Flow,
			base: ChatThread,
			agent: AssistantAgent = {},
		) => {
			const message = text === null ? threadOpening(base) : text.trim();
			if (!message || running.current) return;
			const controller = new AbortController();
			running.current = controller;
			const baseJson = JSON.stringify(flow);
			const id = crypto.randomUUID();
			const request = {
				...chatRequest(base, {
					projectId,
					flowName,
					flow,
					...(text === null ? {} : { message }),
				}),
				...agent,
			};
			const started = startAnswer(base, message, {
				person: `${id}:person`,
				agent: `${id}:agent`,
			});
			current.current = started;
			setThread(started);
			setStreaming(true);
			setActivity(null);
			void followChat({
				client,
				request,
				signal: controller.signal,
				onEvent: (event) => {
					if (event.type === "activity") setActivity(event.text);
					else setThread((now) => applyChatEvent(now, event, baseJson));
				},
			}).then((end) => {
				if (running.current !== controller) return;
				running.current = null;
				setStreaming(false);
				setActivity(null);
				if (end.kind === "stopped")
					setThread((now) => endAnswer(now, { stopped: true }));
				else if (end.kind === "broken")
					setThread((now) =>
						endAnswer(now, { error: end.message ?? NO_ANSWER }),
					);
			});
		},
		[projectId, flowName],
	);

	const send = useCallback(
		(text: string, flow: Flow, agent?: AssistantAgent) =>
			post(text, flow, current.current, agent),
		[post],
	);

	const letGo = useCallback(() => {
		running.current?.abort();
		running.current = null;
		setStreaming(false);
		setActivity(null);
	}, []);

	const open = useCallback(
		(flow: Flow, agent?: AssistantAgent) =>
			post(null, flow, current.current, agent),
		[post],
	);

	const start = useCallback(
		(thread: ChatThread, flow?: Flow) => {
			letGo();
			current.current = thread;
			setThread(thread);
			if (flow) post(null, flow, thread);
		},
		[letGo, post],
	);

	const stop = useCallback(() => running.current?.abort(), []);

	const reset = useCallback(() => {
		letGo();
		current.current = EMPTY_THREAD;
		setThread(EMPTY_THREAD);
	}, [letGo]);

	const markProposal = useCallback(
		(messageId: string, status: ProposalStatus) =>
			setThread((current) => setProposalStatus(current, messageId, status)),
		[],
	);

	return {
		thread,
		streaming,
		activity,
		send,
		open,
		start,
		stop,
		reset,
		markProposal,
	};
}
