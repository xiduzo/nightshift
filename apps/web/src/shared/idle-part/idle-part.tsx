import {
	Alert,
	AlertAction,
	AlertDescription,
	AlertTitle,
} from "@nightshift/ui/components/alert";
import { Button } from "@nightshift/ui/components/button";
import { CircleAlertIcon } from "lucide-react";
import {
	type ComponentType,
	type ReactNode,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";

const IDLE_WITHIN_MS = 4_000;
const WITHOUT_IDLE_MS = 300;
const SIGN_AFTER_MS = 300;

const waiting = new Set<() => void>();
let pageReady = false;
let planned = false;

function loadWaiting() {
	planned = false;
	for (const start of [...waiting]) {
		waiting.delete(start);
		start();
	}
}

function plan() {
	if (planned || waiting.size === 0) return;
	planned = true;
	if (typeof requestIdleCallback === "function") {
		requestIdleCallback(loadWaiting, { timeout: IDLE_WITHIN_MS });
	} else {
		setTimeout(loadWaiting, WITHOUT_IDLE_MS);
	}
}

export function useIdleParts() {
	useEffect(() => {
		pageReady = true;
		plan();
		addEventListener("online", plan);
		return () => removeEventListener("online", plan);
	}, []);
}

type Load<Props> =
	| { status: "waiting" | "loading" | "failed" }
	| { status: "loaded"; part: ComponentType<Props> };

export function idlePart<Props extends object>(
	load: () => Promise<ComponentType<Props>>,
	{ what, whileLoading }: { what: string; whileLoading: ReactNode },
): ComponentType<Props> & { useReady: (wanted: boolean) => boolean } {
	let state: Load<Props> = { status: "waiting" };
	const watchers = new Set<() => void>();
	const set = (next: Load<Props>) => {
		state = next;
		for (const watcher of [...watchers]) watcher();
	};
	const watch = (watcher: () => void) => {
		watchers.add(watcher);
		return () => {
			watchers.delete(watcher);
		};
	};
	const now = () => state;
	const start = () => {
		waiting.delete(start);
		if (state.status === "loading" || state.status === "loaded") return;
		set({ status: "loading" });
		load().then(
			(part) => set({ status: "loaded", part }),
			() => {
				set({ status: "failed" });
				waiting.add(start);
			},
		);
	};
	function Part(props: Props) {
		const shown = useSyncExternalStore(watch, now, now);
		useEffect(() => {
			if (now().status === "waiting") start();
		}, []);
		if (shown.status === "loaded") return <shown.part {...props} />;
		if (shown.status !== "failed") return whileLoading;
		return (
			<Alert variant="destructive">
				<CircleAlertIcon />
				<AlertTitle>{what} did not load</AlertTitle>
				<AlertDescription>
					Check your connection, then try again.
				</AlertDescription>
				<AlertAction>
					<Button variant="outline" size="sm" onClick={start}>
						Try again
					</Button>
				</AlertAction>
			</Alert>
		);
	}
	function useReady(wanted: boolean) {
		const shown = useSyncExternalStore(watch, now, now);
		const [late, setLate] = useState(false);
		useEffect(() => {
			if (!wanted) return;
			start();
			const timer = setTimeout(() => setLate(true), SIGN_AFTER_MS);
			return () => {
				clearTimeout(timer);
				setLate(false);
			};
		}, [wanted]);
		return shown.status === "loaded" || (wanted && late);
	}
	waiting.add(start);
	if (pageReady) plan();
	return Object.assign(Part, { useReady });
}
