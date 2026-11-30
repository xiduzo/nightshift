import type { ActionAnswer } from "./push-data";

export const LOCK_SCREEN_VIA = "lock_screen" as const;

export function lockScreenAnswer(answer: ActionAnswer) {
	return { ...answer, via: LOCK_SCREEN_VIA };
}
