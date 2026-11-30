import {
	arrangeTasks,
	learningKey,
	type NoteScope,
	type ReviewTask,
	useSettleLearnings,
} from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/shared/api";
import { knowledgeQueries } from "../queries";

const UNDO_MS = 5000;

function store(): Storage | undefined {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
}

function useDismissed(projectId: string) {
	const key = `nightshift.knowledge-dismissed:${projectId}`;
	const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => {
		try {
			const raw = store()?.getItem(key);
			const list: unknown = raw ? JSON.parse(raw) : [];
			return new Set(Array.isArray(list) ? list.map(String) : []);
		} catch {
			return new Set();
		}
	});
	return {
		dismissed,
		dismiss: (id: string) => {
			const next = new Set([...dismissed, id]);
			setDismissed(next);
			store()?.setItem(key, JSON.stringify([...next]));
		},
	};
}

export type Review = ReturnType<typeof useReview>;

export function useReview(projectId: string) {
	const review = useQuery(knowledgeQueries.review(projectId));
	const { dismissed, dismiss } = useDismissed(projectId);
	const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
	const [later, setLater] = useState<string[]>([]);
	const [forward, setForward] = useState<string | null>(null);
	const release = (key: string) =>
		setHeld((now) => new Set([...now].filter((other) => other !== key)));
	const { settled, settle: send } = useSettleLearnings(orpc, {
		onFailed: ({ title, message, learning }) => {
			release(learningKey(learning));
			toast.error(`${title}: ${message}`);
		},
	});

	const tasks = useMemo(() => review.data ?? [], [review.data]);
	const queue = useMemo(
		() =>
			arrangeTasks(
				tasks.filter(
					(task) =>
						task.kind !== "learning" ||
						!(
							held.has(learningKey(task.learning)) ||
							settled.has(learningKey(task.learning))
						),
				),
				{ gone: dismissed, later, forward },
			),
		[tasks, dismissed, held, settled, later, forward],
	);

	const waiting = useRef(new Map<string, () => void>());
	useEffect(() => {
		const list = waiting.current;
		return () => {
			for (const send of list.values()) send();
		};
	}, []);

	const settle = (
		task: Extract<ReviewTask, { kind: "learning" }>,
		decision: "keep" | "delete",
		options: { said: string; scope?: NoteScope },
	) => {
		const key = learningKey(task.learning);
		const goOut = () => {
			clearTimeout(timer);
			waiting.current.delete(key);
			send(task.learning, decision, options.scope);
		};
		const timer = setTimeout(goOut, UNDO_MS);
		waiting.current.set(key, goOut);
		setHeld((now) => new Set([...now, key]));
		setForward(null);
		toast(options.said, {
			duration: UNDO_MS,
			action: {
				label: "Undo",
				onClick: () => {
					clearTimeout(timer);
					waiting.current.delete(key);
					release(key);
					setForward(task.id);
				},
			},
		});
	};

	return {
		total: tasks.length,
		queue,
		loading: review.isLoading,
		error: review.error,
		settle,
		dismiss,
		putOff: (id: string) => {
			setForward(null);
			setLater((now) => [...now.filter((other) => other !== id), id]);
		},
		bringForward: setForward,
		bringForwardNode: (node: string) =>
			setForward(tasks.find((task) => task.node === node)?.id ?? null),
	};
}
