import { usePushPrefetch } from "./prefetch";
import { usePushRegistration } from "./registration";

export function usePhonePush(): void {
	usePushRegistration();
	usePushPrefetch();
}
