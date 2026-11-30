import type { OutcomeColor } from "@nightshift/flows";
import { type ReactNode, useEffect, useRef } from "react";

import type { HeaderItem } from "@/shared/header";
import { NativeButtonRow, NativeSection } from "@/shared/native-list";

export type AnswerBar = {
	choice: {
		name: string;
		color: OutcomeColor | null;
		destructive: boolean;
	} | null;
	prompt: string;
	action: {
		label: string;
		busyLabel: string;
		busy: boolean;
		disabled: boolean;
	} | null;
};

export type GateQueue = {
	lead: ReactNode;
	right: readonly HeaderItem[];
	onBar: (bar: AnswerBar | null, send: () => void) => void;
};

function nothing() {}

export function useQueueBar(
	queue: GateQueue | undefined,
	bar: AnswerBar,
	send: () => void,
) {
	const onBar = useRef(queue?.onBar);
	onBar.current = queue?.onBar;
	useEffect(() => {
		onBar.current?.(bar, send);
	});
	useEffect(() => () => onBar.current?.(null, nothing), []);
}

export function SendSection({
	bar,
	onSend,
	footer,
}: {
	bar: AnswerBar;
	onSend: () => void;
	footer?: string;
}) {
	const { action } = bar;
	if (!action) return null;
	return (
		<NativeSection footer={footer}>
			<NativeButtonRow
				label={action.busy ? action.busyLabel : action.label}
				destructive={bar.choice?.destructive}
				disabled={action.disabled || action.busy}
				onPress={onSend}
			/>
		</NativeSection>
	);
}
