import type { OutcomeColor } from "@nightshift/flows";

import type { AnswerBar } from "../answer";
import { waitsText } from "./queue";

export type NeedsBar = AnswerBar & {
	position: number;
	total: number;
	from: string;
};

export type AccessoryView = {
	caption: string | null;
	label: string;
	color: OutcomeColor | null;
	short: string;
	action: { label: string; disabled: boolean } | null;
};

export function accessoryView(
	bar: NeedsBar | null,
	waiting: number,
): AccessoryView | null {
	const short = waitsText(waiting);
	if (!bar) {
		if (waiting === 0) return null;
		return { caption: null, label: short, color: null, short, action: null };
	}
	const { action } = bar;
	return {
		caption: `${bar.position} of ${bar.total} · ${bar.from}`,
		label: bar.choice?.name ?? bar.prompt,
		color: bar.choice?.color ?? null,
		short,
		action: action
			? {
					label: action.busy ? action.busyLabel : action.label,
					disabled: action.disabled || action.busy,
				}
			: null,
	};
}

export function createBarStore() {
	let bar: NeedsBar | null = null;
	let send: () => void = () => {};
	const listeners = new Set<() => void>();
	return {
		get: (): NeedsBar | null => bar,
		subscribe(listener: () => void): () => void {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		set(next: NeedsBar | null, onSend: () => void): void {
			send = onSend;
			if (JSON.stringify(next) === JSON.stringify(bar)) return;
			bar = next;
			for (const listener of listeners) listener();
		},
		send(): void {
			send();
		},
	};
}
