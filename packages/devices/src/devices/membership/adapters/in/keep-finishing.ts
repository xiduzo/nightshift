export function startKeepFinishing(
	keepFinishing: (signal: AbortSignal, everyMs?: number) => void,
	signal: AbortSignal,
	everyMs?: number,
): void {
	keepFinishing(signal, everyMs);
}
