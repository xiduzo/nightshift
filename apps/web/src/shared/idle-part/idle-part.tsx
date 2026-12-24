import {
	type ComponentType,
	type LazyExoticComponent,
	lazy,
	useEffect,
	useState,
} from "react";

const IDLE_WITHIN_MS = 4_000;
const WITHOUT_IDLE_MS = 300;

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
	}, []);
}

export function idlePart<Props extends object>(
	load: () => Promise<ComponentType<Props>>,
): ComponentType<Props> & { useReady: (wanted: boolean) => boolean } {
	let loaded: ComponentType<Props> | undefined;
	let loading: Promise<{ default: ComponentType<Props> }> | undefined;
	const once = () => {
		loading ??= load().then((part) => {
			loaded = part;
			return { default: part };
		});
		return loading;
	};
	const start = () => {
		waiting.delete(start);
		once().catch(() => {
			loading = undefined;
		});
	};
	const Later: LazyExoticComponent<ComponentType<Props>> = lazy(once);
	function Part(props: Props) {
		const [Shown] = useState<ComponentType<Props>>(() => loaded ?? Later);
		return <Shown {...props} />;
	}
	function useReady(wanted: boolean) {
		const [ready, setReady] = useState(loaded !== undefined);
		useEffect(() => {
			if (!wanted || ready) return;
			let asked = true;
			const show = () => {
				if (asked) setReady(true);
			};
			waiting.delete(start);
			once().then(show, show);
			return () => {
				asked = false;
			};
		}, [wanted, ready]);
		return ready;
	}
	waiting.add(start);
	if (pageReady) plan();
	return Object.assign(Part, { useReady });
}
