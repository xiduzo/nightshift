export const WEB_VIA = "web" as const;

export function webGateAnswer<T extends object>(answer: T) {
	return { ...answer, via: WEB_VIA };
}
