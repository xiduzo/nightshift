export const PHONE_VIA = "phone" as const;

export function phoneGateAnswer<T extends object>(answer: T) {
	return { ...answer, via: PHONE_VIA };
}
