import { Badge } from "@nightshift/ui/components/badge";
import { Kbd } from "@nightshift/ui/components/kbd";
import { cn } from "@nightshift/ui/lib/utils";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type WheelEvent,
} from "react";
import { createPortal } from "react-dom";
import type { Point } from "../metro-model";
import type { Guess } from "./ring-guess";
import { SearchList } from "./ring-list";
import {
	type Aim,
	aimAt,
	type BandItem,
	bandPages,
	defaultPick,
	kitsPage,
	litIn,
	NO_AIM,
	type Picked,
	pageLetters,
	picked,
	placeOfChoice,
	RING,
	RING_SLOTS,
	type RingChoice,
	type RingSlot,
	slotByKey,
	slotLabel,
	slotOf,
	stepItem,
	turnPage,
} from "./ring-model";
import { Hub, type Peek, shapeOfPick, Wheel } from "./ring-wheel";
import { Flick, Legend, type RingPlace, Where } from "./ring-where";

export type RingStart = { center: Point; pressed: boolean; shown: boolean };

const HOLD_MS = 300;
const WHEEL_STEP = 60;

type Mode = { kind: "ring" } | { kind: "search"; query: string };

export function RingMenu({
	start,
	place,
	choices,
	recent,
	guesses,
	onPlace,
	onClose,
}: {
	start: RingStart;
	place: RingPlace;
	choices: readonly RingChoice[];
	recent: readonly string[];
	guesses: readonly Guess[];
	onPlace: (choice: RingChoice) => void;
	onClose: () => void;
}) {
	const { center } = start;
	const [pressed, setPressed] = useState(start.pressed);
	const [shown, setShown] = useState(start.shown);
	const [pointer, setPointer] = useState<Point>({ x: 0, y: 0 });
	const [keyed, setKeyed] = useState<Aim | null>(null);
	const [band, setBand] = useState<{ slot: RingSlot; page: number } | null>(
		null,
	);
	const [mode, setMode] = useState<Mode>({ kind: "ring" });
	const locked = useRef<RingSlot | null>(null);
	const held = useRef<Aim | null>(null);
	const scrolled = useRef(0);

	const guessed = useMemo(
		() =>
			guesses.flatMap((guess) => {
				const choice = choices.find((each) => each.key === guess.key);
				return choice ? [{ choice, why: guess.why }] : [];
			}),
		[guesses, choices],
	);
	const guessChoices = useMemo(
		() => guessed.map((each) => each.choice),
		[guessed],
	);
	const peeks: Peek[] = guessed.map((each, index) => ({
		...each,
		first: index === 0,
	}));
	const pagesBySlot = useMemo(
		() =>
			new Map(
				RING_SLOTS.map(({ slot }) => [slot, bandPages(choices, slot)] as const),
			),
		[choices],
	);
	const pagesOf = useCallback(
		(slot: RingSlot): BandItem[][] => pagesBySlot.get(slot) ?? [],
		[pagesBySlot],
	);
	const lit = (slot: RingSlot) => litIn(choices, recent, guessChoices, slot);
	const pageOf = (slot: RingSlot) =>
		band?.slot === slot
			? band.page
			: (placeOfChoice(pagesOf(slot), lit(slot)?.key)?.page ?? 0);
	const keyedAim = (slot: RingSlot): Aim => {
		const spot = placeOfChoice(pagesOf(slot), lit(slot)?.key);
		return spot ? { slot, ...spot } : { slot, page: 0, item: null };
	};

	const reach = Math.hypot(pointer.x, pointer.y);
	if (reach < RING.hub) locked.current = null;
	else if (reach < RING.family || locked.current === null)
		locked.current = aimAt(pointer, null, pagesOf).slot;
	const pointed =
		shown && locked.current
			? aimAt(
					pointer,
					{ slot: locked.current, page: pageOf(locked.current) },
					pagesOf,
				)
			: aimAt(pointer, null, pagesOf);
	if (keyed) held.current = keyed;
	else if (pointed.slot !== null) held.current = pointed;
	const aim =
		keyed ?? (pointed.slot !== null ? pointed : (held.current ?? NO_AIM));
	const page =
		aim.slot === null ? 0 : aim.item === null ? pageOf(aim.slot) : aim.page;
	const pages = aim.slot ? pagesOf(aim.slot) : [];
	const result = aim.slot
		? picked({ ...aim, page }, pages, lit(aim.slot))
		: null;
	const fallback =
		aim.slot === null ? defaultPick(choices, recent, guessChoices) : null;
	const letters = pageLetters(pages[page] ?? []);

	const choose = useCallback(
		(chosen: Picked, slot: RingSlot | null) => {
			if (chosen === null) return;
			if (chosen.kind === "kits") {
				if (slot === null) return;
				const next = kitsPage(pagesOf(slot));
				setShown(true);
				setBand({ slot, page: next });
				setKeyed((now) => (now ? { slot, page: next, item: 0 } : now));
				return;
			}
			onPlace(chosen.choice);
			onClose();
		},
		[onPlace, onClose, pagesOf],
	);

	const move = useCallback(
		(event: { clientX: number; clientY: number }) => {
			const next = { x: event.clientX - center.x, y: event.clientY - center.y };
			setPointer(next);
			if (Math.hypot(next.x, next.y) >= RING.hub) setKeyed(null);
		},
		[center],
	);

	const latest = useRef({ result, choose, aim, fallback });
	latest.current = { result, choose, aim, fallback };

	useEffect(() => {
		if (!pressed) return;
		const timer = setTimeout(() => setShown(true), HOLD_MS);
		const up = () => {
			setPressed(false);
			const { result: now, choose: pick, aim: at } = latest.current;
			if (now === null) setShown(true);
			else pick(now, at.slot);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up, { once: true });
		return () => {
			clearTimeout(timer);
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
		};
	}, [pressed, move]);

	const takeDefault = useCallback(() => {
		const { fallback: first, choose: pick } = latest.current;
		if (first) pick({ kind: "choice", choice: first.choice }, null);
	}, []);

	const flipPage = (slot: RingSlot, step: 1 | -1) => {
		const from: Aim = { slot, page: pageOf(slot), item: null };
		const next = turnPage(pagesOf(slot), from, step);
		setBand({ slot, page: next.page });
		return next;
	};

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				if (mode.kind === "ring") onClose();
				else setMode({ kind: "ring" });
				return;
			}
			if (mode.kind !== "ring") return;
			const slot = slotByKey(event.key);
			if (slot) {
				event.preventDefault();
				setShown(true);
				setKeyed(keyedAim(slot));
				return;
			}
			const open =
				aim.slot ?? (fallback ? slotOf(fallback.choice) : ("do" as const));
			if (event.key === "Tab") {
				event.preventDefault();
				setShown(true);
				setKeyed(flipPage(open, event.shiftKey ? -1 : 1));
				return;
			}
			if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
				event.preventDefault();
				setShown(true);
				const from = aim.slot ? { ...aim, page } : keyedAim(open);
				const next = stepItem(
					pagesOf(open),
					from,
					event.key === "ArrowRight" ? 1 : -1,
				);
				setBand({ slot: open, page: next.page });
				setKeyed(next);
				return;
			}
			if (event.key === "Enter") {
				event.preventDefault();
				if (result) choose(result, aim.slot);
				else takeDefault();
				return;
			}
			if (
				event.key.length !== 1 ||
				event.key === " " ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey
			)
				return;
			event.preventDefault();
			const index =
				shown && aim.slot ? letters.indexOf(event.key.toUpperCase()) : -1;
			const item = pages[page]?.[index];
			if (item) {
				choose(item, aim.slot);
				return;
			}
			setShown(true);
			setMode({ kind: "search", query: event.key });
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	});

	const onWheel = (event: WheelEvent) => {
		if (aim.slot === null || pages.length < 2) return;
		scrolled.current += event.deltaY;
		if (Math.abs(scrolled.current) < WHEEL_STEP) return;
		const step = scrolled.current > 0 ? 1 : -1;
		scrolled.current = 0;
		const next = flipPage(aim.slot, step);
		if (keyed) setKeyed(next);
	};

	return createPortal(
		// biome-ignore lint/a11y/useKeyWithClickEvents: the window listener above takes the keys of the ring.
		<div
			role="dialog"
			aria-label="Add a station"
			className={cn(
				"fixed inset-0 z-50 transition-[backdrop-filter,background-color] duration-150 motion-reduce:transition-none",
				(shown || mode.kind !== "ring") && "bg-background/60 backdrop-blur-sm",
				pressed && "cursor-grabbing",
			)}
			onPointerMove={pressed ? undefined : move}
			onWheel={onWheel}
			onClick={(event) => {
				if (pressed || event.target !== event.currentTarget) return;
				if (mode.kind !== "ring") {
					onClose();
					return;
				}
				const far = Math.hypot(
					event.clientX - center.x,
					event.clientY - center.y,
				);
				if (far > RING.reach + 60) onClose();
				else if (far < RING.hub && result === null) takeDefault();
				else choose(result, aim.slot);
			}}
		>
			<div className="absolute" style={{ left: center.x, top: center.y }}>
				{mode.kind === "ring" && shown ? (
					<>
						<Wheel
							aim={aim}
							page={page}
							pages={pages}
							letters={letters}
							result={result}
							peeks={peeks}
						/>
						<Hub
							{...hubText(aim.slot, result, fallback)}
							shape={shapeOfPick(
								result ??
									(fallback
										? { kind: "choice", choice: fallback.choice }
										: null),
							)}
						/>
						<Where place={place} center={center} />
						<Legend />
					</>
				) : null}
				{mode.kind === "ring" && !shown && result ? (
					<Flick pointer={pointer} result={result} slot={aim.slot} />
				) : null}
				{mode.kind === "search" ? (
					<div className="absolute top-0 left-0 -translate-y-1/2">
						<SearchList
							choices={choices}
							query={mode.query}
							onQuery={(query) => setMode({ kind: "search", query })}
							onPick={(choice) => choose({ kind: "choice", choice }, null)}
						/>
						<Badge variant="secondary" className="mt-2">
							<Kbd>Esc</Kbd> brings the ring back
						</Badge>
					</div>
				) : null}
			</div>
		</div>,
		document.body,
	);
}

function hubText(
	slot: RingSlot | null,
	result: Picked,
	fallback: { choice: RingChoice; guessed: boolean } | null,
): { title: string; label: string; line: string } {
	if (slot !== null && result !== null)
		return result.kind === "kits"
			? { title: slotLabel(slot), label: "Kits", line: "" }
			: { title: slotLabel(slot), label: result.choice.label, line: "" };
	if (fallback)
		return {
			title: fallback.guessed ? "Suggested" : "Last pick",
			label: fallback.choice.label,
			line: "Enter takes it",
		};
	return { title: "", label: "Add a step", line: "Point at a family" };
}
