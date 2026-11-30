export type PhoneLock = "biometric" | "passcode" | "none";

export type AnswerCheck = "send" | "check" | "not-set-up";

export function answerCheck(
	gate: { lockScreen: boolean },
	lock: PhoneLock,
): AnswerCheck {
	if (gate.lockScreen) return "send";
	return lock === "none" ? "not-set-up" : "check";
}

export type CheckFailure = "cancelled" | "not-set-up" | "locked-out" | "failed";

export function checkFailure(error: string): CheckFailure {
	switch (error) {
		case "user_cancel":
		case "system_cancel":
		case "app_cancel":
		case "user_fallback":
			return "cancelled";
		case "not_enrolled":
		case "not_available":
		case "passcode_not_set":
			return "not-set-up";
		case "lockout":
			return "locked-out";
		default:
			return "failed";
	}
}

export const CHECK_COPY: Record<
	CheckFailure,
	{ title: string; description: string }
> = {
	cancelled: {
		title: "Your answer was not sent",
		description: "You cancelled the check. Tap Send to try again.",
	},
	"not-set-up": {
		title: "Add a screen lock to answer",
		description:
			"This Gate needs Face ID, a fingerprint or a passcode. Add one in the Settings app of your phone. Then send your answer again.",
	},
	"locked-out": {
		title: "Your phone stopped the check",
		description:
			"You tried too many times. Unlock your phone with its passcode. Then send your answer again.",
	},
	failed: {
		title: "Your phone could not check that it is you",
		description: "Your answer was not sent. Tap Send to try once more.",
	},
};
